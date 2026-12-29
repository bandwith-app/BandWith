import { test, expect, type Page } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { eventDetail, intoLive, liveOptions, openEvent } from '../support/flows';
import { openHub, hubRow } from '../support/hub';
import { backToSong, expectPlaying, expectSong, liveMain, liveTransport, openSetlistView, stopLive } from '../support/live';
import { openRepertoire, openSong, openSongOptions, songPage } from '../support/songs';
import { asToni, BAND_ID, diary, notices, onServer, OUT, person, signIn, sql, type Person } from './people';
import { addSounds, openSet, starts, writing, inEditor } from './songDay';
import { openRiderStage, pdfText } from './gigPages';
import { openNotice } from './sees';

/**
 * What only two real accounts on two phones can show, new in 2.1: who counts in changed while the other
 * is in Live, the key and the click's side changed on the song that is loaded, "How do you plug in?",
 * two admins on one stage plot, and a member's rider PDF.
 */
const GIG = 'Two Phones Night';
const SET = 'Two Phones set';
const LIST = 'c0000000-0000-4000-8000-000000000060';
const EVENT = 'e0000000-0000-4000-8000-000000000060';
const TONI = 'a0000000-0000-4000-8000-000000000001';
const GIAN = 'a0000000-0000-4000-8000-000000000002';
const MARTA = 'a0000000-0000-4000-8000-000000000003';
const SONG = 'First Light';
const REQUIREMENTS = 'Six bottles of still water by the desk.';
const btn = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const dialog = (p: Person, name: string) => p.page.getByRole('dialog', { name: p.t(name), exact: true }).filter({ visible: true }).last();

/** 40 s of a soft tone: plays in any browser, and has no click of its own. */
function tone(name: string, hz: number): string {
  const rate = 22050, n = rate * 180;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 4000), 44 + i * 2);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}${name}.wav`, b);
  return `${OUT}${name}.wav`;
}

const inLive = async (p: Person) => {
  await p.reopen();
  await openEvent(p, GIG);
  await intoLive(p);
  await p.settle();
  await expectSong(p.page, SONG);
};
const options = async (p: Person) => {
  await liveOptions(p, p.page.locator('[data-bw-stage]').filter({ visible: true }).last()).click();
  await p.settle();
  return dialog(p, 'Options');
};
const countSheet = async (p: Person) => {
  await (await options(p)).getByRole('button', { name: p.t('Count-in'), exact: true }).click();
  await p.settle();
  return dialog(p, 'Count-in');
};
const closeSheet = async (p: Person, sheet: ReturnType<typeof dialog>) => {
  await sheet.getByRole('button', { name: p.t('Close'), exact: true }).click();
  await p.settle();
};
/** Play opens Playback over Live: back to Live, where Stop and the click's side are. It goes on playing. */
const backToLive = async (p: Person) => {
  const back = p.page.getByRole('dialog', { name: p.t('Playback'), exact: true }).getByRole('button', { name: p.t('Back to Live'), exact: true });
  if (await back.waitFor({ timeout: 5_000 }).then(() => true, () => false)) await back.click();
  await p.settle();
};
/** Every count number a phone shows in the next seconds. */
const numbers = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((done) => {
        const seen: string[] = [];
        const t0 = performance.now();
        const frame = () => {
          const n = document.querySelector('[data-testid="countin-number"]')?.textContent ?? '';
          if (n && seen[seen.length - 1] !== n) seen.push(n);
          if (performance.now() - t0 > 6_000) return done(seen);
          requestAnimationFrame(frame);
        };
        frame();
      }),
  );
const line = (p: Person) => p.page.locator('[data-line][data-follow-now]').filter({ visible: true }).first().getAttribute('data-line', { timeout: 1_000 }).catch(() => null);
const chords = async (p: Person) => (await p.page.locator('[data-stage-song-body]').filter({ visible: true }).first().locator('.bw-chord').filter({ visible: true }).allInnerTexts()).map((c) => c.trim());

const plugsOf = (user: string) => sql<{ picks: string[]; by: string }>(`select picks, set_by as by from band_plug_ins where band_id = '${BAND_ID}' and user_id = '${user}'`);
const listOf = () => sql<{ id: string }>(`select x ->> 'id' as id from band_stage, jsonb_array_elements(inputs) x where band_id = '${BAND_ID}'`).map((r) => r.id);
const channels = (user: string) => listOf().filter((id) => id.startsWith(`m.${user.slice(-8)}.`)).map((id) => id.split('.')[3]).sort();
const takeOff = (user: string) =>
  asToni(`UPDATE band_stage SET inputs = (SELECT jsonb_agg(x) FROM jsonb_array_elements(inputs) x WHERE x ->> 'id' NOT LIKE 'm.${user.slice(-8)}.%') WHERE band_id = '${BAND_ID}';`);
const openBandRider = async (p: Person) => {
  await p.reopen();
  await openHub(p);
  await hubRow(p, 'Riders & stage').click();
  await p.settle();
  await p.page.getByTestId('band-riders').filter({ visible: true }).getByRole('button', { name: new RegExp(`^${p.t('Band rider')}`) }).first().click();
  // How everyone plugs in is under the input list.
  await p.page.getByRole('button', { name: new RegExp(`^${p.t('Input list')}`) }).filter({ visible: true }).first().click();
  await expect(p.page.getByTestId('plug-ins').filter({ visible: true }).first()).toBeVisible();
  await p.settle();
};
const plugRow = (p: Person, user: string) => p.page.locator(`[data-plug^="${user.slice(-8)}:"]`).filter({ visible: true }).first();
const openRow = async (p: Person, user: string) => {
  const head = plugRow(p, user).locator('button[aria-expanded]').first();
  await head.scrollIntoViewIfNeeded();
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await p.settle();
  return plugRow(p, user);
};

test('on stage and around it, on two and three phones', async () => {
  asToni(`
    UPDATE profiles SET instrument = CASE id::text WHEN '${TONI}' THEN 'Vocals' WHEN '${GIAN}' THEN 'Bass' ELSE 'Guitar' END WHERE id IN ('${TONI}', '${GIAN}', '${MARTA}');
    INSERT INTO setlists (id, band_id, name, created_by) VALUES ('${LIST}', '${BAND_ID}', '${SET}', '${TONI}');
    INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) SELECT '${LIST}', id, row_number() over (order by title), 1 FROM songs WHERE band_id = '${BAND_ID}';
    INSERT INTO events (id, band_id, title, event_type, event_date, start_time, end_time, status, setlist_id, venue_name, created_by)
      VALUES ('${EVENT}', '${BAND_ID}', '${GIG}', 'gig', (now() AT TIME ZONE 'America/New_York')::date, '23:00', '23:50', 'confirmed', '${LIST}', 'Union Hall', '${TONI}');
    INSERT INTO event_members (event_id, user_id, status, role)
      VALUES ('${EVENT}', '${TONI}', 'confirmed', 'Vocals'), ('${EVENT}', '${GIAN}', 'confirmed', 'Bass'), ('${EVENT}', '${MARTA}', 'confirmed', 'Guitar')
      ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'confirmed', role = EXCLUDED.role;
    UPDATE songs SET lyrics = E'# Verse 1\\n[G]One line to [C]play\\n[D]Another line to [G]play\\n[G]A third line to [C]play\\n[D]The last line to [G]play' WHERE band_id = '${BAND_ID}';`);
  const people: Person[] = [];
  const { step, failed, note } = diary(() => people);
  const { p: toni } = await person('toni', 'toni@two.test');
  const { p: marta } = await person('marta', 'marta@two.test');
  const { p: gian } = await person('gian', 'gian@two.test');
  people.push(toni, marta, gian);

  // ------------------------------------------------------------ who counts in
  await step('C1 Toni and Marta are in Live; Toni hands the count to somebody in the band', async () => {
    await inLive(marta);
    await inLive(toni);
    const sheet = await countSheet(toni);
    await sheet.getByRole('button', { name: toni.t('Someone in the band'), exact: true }).click();
    await onServer('saved for the band', () => sql(`select count_in_by from bands where id = '${BAND_ID}'`), [{ count_in_by: 'band' }]);
    await closeSheet(toni, sheet);
  });
  await step('C2 Play: the song starts at once, and Marta, who opened nothing, gets no count either', async () => {
    const seen = numbers(marta.page);
    await liveTransport(toni.page).getByRole('button', { name: toni.t('Play: the song starts at once'), exact: true }).click();
    await expectPlaying(toni);
    await expect.poll(async () => { const [a, b] = await Promise.all([line(toni), line(marta)]); return !!a && a === b; }, { timeout: 15_000 }).toBe(true);
    expect(await seen, 'numbers on Marta’s phone').toEqual([]);
    await stopLive(toni);
  });
  await step('C3 Marta’s count-in sheet says who counts now', async () => {
    const sheet = await countSheet(marta);
    await expect(sheet.getByRole('region', { name: marta.t('For the whole band') })).toContainText(marta.t('Someone in the band'));
    await closeSheet(marta, sheet);
  });
  await step('C4 Toni gives it back to the app: Marta counts 1 2 3 4 again', async () => {
    const sheet = await countSheet(toni);
    await sheet.getByRole('button', { name: toni.t('The app'), exact: true }).click();
    await onServer('saved for the band', () => sql(`select count_in_by from bands where id = '${BAND_ID}'`), [{ count_in_by: 'app' }]);
    await closeSheet(toni, sheet);
    const seen = numbers(marta.page);
    await liveTransport(toni.page).getByRole('button', { name: toni.t('Play: count in the band, then the song starts'), exact: true }).click();
    expect(await seen).toEqual(['1', '2', '3', '4']);
    await stopLive(toni);
  });

  // ------------------------------------------------------------ the loaded song
  await step('K1 the first song gets a backing track, on bars, in G', async () => {
    await toni.reopen();
    await openRepertoire(toni);
    await openSong(toni, SONG);
    await (await openSongOptions(toni)).getByRole('button', { name: starts(toni.t('Edit song')) }).first().click();
    await addSounds(toni, tone('recording', 220), tone('track', 330));
    await inEditor(toni, 'Save').click();
    await expect(toni.page.getByTestId('song-editor').filter({ visible: true })).toHaveCount(0, { timeout: 60_000 });
    await onServer('the track', () => sql<{ a: boolean; b: boolean }>(`select audio_url is not null as a, backing_track as b from songs where band_id = '${BAND_ID}' and title = '${SONG}'`)[0], { a: true, b: true });
    asToni(`UPDATE songs SET key = 'G', track_plan = jsonb_build_object('v', 1, 'file', audio_url, 'bpm', 100, 'segments', jsonb_build_array(jsonb_build_object('at', 0, 'bpm', 100)), 'bar1', 0, 'from', 'hand',
      'ok', jsonb_build_object('grid', true, 'sections', true, 'lyrics', false), 'sections', jsonb_build_array(jsonb_build_object('name', 'Verse 1', 'bars', 70, 'lines', '[]'::jsonb)), 'key', 'G', 'track', 1, 'click', 0.8)
      WHERE band_id = '${BAND_ID}' AND title = '${SONG}';`);
  });
  await step('K2 Toni runs playback with the click on the right; Marta follows', async () => {
    // Chosen on this phone (the song's Track, Sound).
    await toni.page.evaluate(() => localStorage.setItem('bw-track-output', 'split'));
    await inLive(marta);
    await inLive(toni);
    const on = toni.page.getByRole('button', { name: toni.t('Playback: run the tracks from here') }).filter({ visible: true });
    if (!(await on.count())) await liveOptions(toni, toni.page.locator('[data-bw-stage]').filter({ visible: true }).last()).click();
    await on.first().click();
    await toni.settle();
    await toni.shot('playback-on');
    const close = toni.page.getByRole('button', { name: toni.t('Close'), exact: true }).filter({ visible: true });
    if (await close.count()) await close.last().click();
    await toni.settle();
    await expect(toni.page.getByRole('button', { name: toni.t('Click on the right. Tap for stereo.') }).filter({ visible: true }).first()).toBeVisible({ timeout: 60_000 });
    await liveMain(toni.page).click();
    await backToLive(toni);
    await expect.poll(async () => { const [a, b] = await Promise.all([line(toni), line(marta)]); return !!a && a === b; }, { timeout: 25_000 }).toBe(true);
    await stopLive(toni);
    expect(await chords(marta)).toContain('G');
  });
  await step('K2b the same Play once more, the key untouched: one tap', async () => {
    await liveMain(toni.page).click();
    await backToLive(toni);
    await expect(liveMain(toni.page), 'one tap on Play').toHaveAttribute('data-state', /going|pause/, { timeout: 10_000 });
    await stopLive(toni);
  });
  await step('K3 Gian moves the song up to A in the setlist: Marta, in Live, reads A', async () => {
    await gian.reopen();
    await openSet(gian, SET);
    await gian.page.locator('[data-set-key]').first().click();
    const sheet = dialog(gian, 'Key in this setlist');
    for (let i = 0; i < 2; i++) await sheet.getByRole('button', { name: gian.t('Transpose up a semitone') }).click();
    await sheet.getByRole('button', { name: gian.t('Done'), exact: true }).click();
    await onServer('the setlist’s key', () => sql(`select ss.key from setlist_songs ss join songs s on s.id = ss.song_id where ss.setlist_id = '${LIST}' and s.title = '${SONG}'`), [{ key: 'A' }]);
    await expect.poll(() => chords(marta), { message: 'Marta’s chords, without touching her phone', timeout: 30_000 }).toContain('A');
    // Toni sings: his phone shows the words without chords.
  });
  /** Both phones: the lines, the one lit, and what the follower's button says. */
  const following = async (when: string) => {
    for (const p of [toni, marta]) {
      await p.shot(`following-${when}`);
      note(`  - ${p.who} ${when}: ${await p.page.evaluate(() => `${document.querySelectorAll('[data-line]').length} lines, lit: ${[...document.querySelectorAll('[data-follow-now]')].map((x) => x.getAttribute('data-line') ?? x.tagName).join() || 'none'}; button: ${[...document.querySelectorAll('[data-v2-transport] [data-state]')].map((x) => `${x.getAttribute('data-state')} ${(x as HTMLElement).innerText.replace(/\s+/g, ' ')}`).join(' / ')}`)}`);
    }
  };
  const sameLine = () => expect.poll(async () => { const [a, b] = await Promise.all([line(toni), line(marta)]); return !!a && a === b; }, { timeout: 25_000 }).toBe(true);
  /** Tonight's file is made: Play is Play again. */
  const ready = async () => {
    await expect(toni.page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Toni’s phone has the new key').toContainText('+2');
    await toni.page.waitForTimeout(2_000);
    await expect(liveMain(toni.page)).not.toHaveAccessibleName(/Preparing/, { timeout: 180_000 });
  };
  await step('K4 the loaded track follows: it plays again, in the new key', async () => {
    await ready();
    await liveMain(toni.page).click();
    await backToLive(toni);
    await toni.page.waitForTimeout(5_000);
    await following('after the new key');
    if ((await liveMain(toni.page).getAttribute('data-state')) === 'play') {
      await liveMain(toni.page).click();
      await backToLive(toni);
      await toni.page.waitForTimeout(5_000);
      await following('after a second tap');
      throw new Error('the first tap on Play did nothing');
    }
    await sameLine();
  });
  await step('K4b the same after both leave Live and come back', async () => {
    await stopLive(toni).catch(() => {});
    await inLive(marta);
    await inLive(toni);
    const on = toni.page.getByRole('button', { name: toni.t('Playback: run the tracks from here') }).filter({ visible: true });
    if (!(await on.count())) await liveOptions(toni, toni.page.locator('[data-bw-stage]').filter({ visible: true }).last()).click();
    if (await on.count()) await on.first().click();
    const close = toni.page.getByRole('button', { name: toni.t('Close'), exact: true }).filter({ visible: true });
    if (await close.count()) await close.last().click();
    await toni.settle();
    await ready();
    await liveMain(toni.page).click();
    await backToLive(toni);
    await toni.page.waitForTimeout(5_000);
    await following('entered again');
    await sameLine();
  });
  await step('K5 the click’s side, tapped back to stereo while it plays: nothing stops, Marta stays with him', async () => {
    const side = toni.page.getByRole('button', { name: toni.t('Click on the right. Tap for stereo.') }).filter({ visible: true }).first();
    await side.click();
    await toni.shot('stereo-asked');
    await expect(toni.page.getByRole('button', { name: toni.t('Click on the right. Tap for stereo.') }).filter({ visible: true })).toHaveCount(0);
    expect(await toni.page.evaluate(() => localStorage.getItem('bw-track-output'))).toBe('stereo');
    await expect(liveMain(toni.page)).toHaveAttribute('data-state', /going|pause/);
    await expect.poll(async () => { const [a, b] = await Promise.all([line(toni), line(marta)]); return !!a && a === b; }, { timeout: 15_000 }).toBe(true);
    await stopLive(toni);
    // Its file (stereo, in A) may still be making. There within 5 seconds of the tap: it plays by itself. Later:
    // nothing sounds, the screen says it is ready, and the next tap plays.
    const bar = async (when: string) => {
      const at = liveMain(toni.page);
      const dock = toni.page.locator('.bw-regia-dock').filter({ visible: true }).first();
      const words = (await dock.innerText({ timeout: 2_000 }).catch(() => '')).replace(/\s+/g, ' ');
      note(`  - K5 ${when}: ${await at.getAttribute('data-state')} "${await at.getAttribute('aria-label')}" | ${words}`);
    };
    // A tap in the half second after Stop is taken for the end of the one on Stop (on purpose): a person's comes later.
    await toni.page.waitForTimeout(1_000);
    await bar('before the tap');
    await liveMain(toni.page).click();
    await bar('right after the tap');
    await backToLive(toni);
    const ready = toni.page.getByText(toni.t('{title} is ready. Tap Play.', { title: 'First Light' })).filter({ visible: true }).first();
    const goes = async () => /going|pause/.test((await liveMain(toni.page).getAttribute('data-state')) ?? '');
    await expect.poll(async () => (await goes()) || (await ready.isVisible()), { timeout: 180_000, message: 'it plays, or says it is ready' }).toBe(true);
    await bar('its file is there');
    if (!(await goes())) {
      note('  - K5 took over 5 s: said ready, the second tap plays');
      await toni.page.waitForTimeout(3_000);
      expect(await goes(), 'nothing starts by itself once let go').toBe(false);
      await liveMain(toni.page).click();
      await backToLive(toni);
      await expect(liveMain(toni.page), 'the tap on the ready song').toHaveAttribute('data-state', /going|pause/, { timeout: 10_000 });
    } else note('  - K5 ready within 5 s: it played by itself');
    await stopLive(toni);
    note(`  - Marta’s big button: ${await liveMain(marta.page).getAttribute('data-state')}`);
  });

  // One song after the other: Play on B, its key just changed, while A plays (second review, 12-29: it was lost).
  await step('K6 A plays, then Play on the next song whose key was just changed: it plays, or says it is ready', async () => {
    const NEXT = 'Last Train';
    const next = `band_id = '${BAND_ID}' AND title = '${NEXT}'`;
    asToni(`UPDATE songs n SET audio_url = a.audio_url, backing_track = true, key = 'G', bpm = a.bpm, track_plan = a.track_plan FROM songs a WHERE n.${next.replace(' AND ', ' AND n.')} AND a.band_id = n.band_id AND a.title = '${SONG}';`);
    await inLive(marta);
    await inLive(toni);
    await ready();
    await liveMain(toni.page).click();
    await backToLive(toni);
    await expect(liveMain(toni.page), 'A sounds').toHaveAttribute('data-state', /going|pause/, { timeout: 15_000 });
    await openSetlistView(toni);
    const row = toni.page.getByRole('listitem').filter({ hasText: NEXT, visible: true }).last();
    asToni(`UPDATE setlist_songs SET key = 'B' WHERE setlist_id = '${LIST}' AND song_id = (SELECT id FROM songs WHERE ${next});`);
    await expect.poll(() => row.innerText(), { message: 'the new key is on the row', intervals: [200], timeout: 30_000 }).toContain('B+4');
    await row.getByRole('button', { name: toni.t('Play {title}', { title: NEXT }), exact: true }).click();
    const bar = async (when: string) => {
      const dock = toni.page.locator('.bw-regia-dock').filter({ visible: true }).first();
      const words = (await dock.innerText({ timeout: 2_000 }).catch(() => '')).replace(/\s+/g, ' ');
      note(`  - K6 ${when}: ${await liveMain(toni.page).getAttribute('data-state')} | ${words}`);
    };
    await bar('after the tap on the row');
    // Its file isn't made: this is the road where the Play was lost.
    await expect(toni.page.locator('.bw-regia-dock').filter({ visible: true }).first(), 'B is still being made').toContainText(toni.t('It plays as soon as it’s ready.'), { timeout: 3_000 });
    await backToLive(toni);
    if (await toni.page.getByRole('tablist', { name: toni.t('Setlist') }).filter({ visible: true }).count()) await backToSong(toni);
    await expectSong(toni.page, NEXT);
    const ready2 = toni.page.getByText(toni.t('{title} is ready. Tap Play.', { title: NEXT })).filter({ visible: true }).first();
    const goes = async () => /going|pause/.test((await liveMain(toni.page).getAttribute('data-state')) ?? '');
    await expect.poll(async () => (await goes()) || (await ready2.isVisible()), { timeout: 180_000, message: 'the Play is not lost: it plays, or says it is ready' }).toBe(true);
    await bar('its file is there');
    if (!(await goes())) {
      note('  - K6 took over 5 s: said ready, the second tap plays');
      await liveMain(toni.page).click();
      await backToLive(toni);
      await expect(liveMain(toni.page), 'the tap on the ready song').toHaveAttribute('data-state', /going|pause/, { timeout: 10_000 });
    } else note('  - K6 it played by itself');
    await expectSong(marta.page, NEXT);
    await stopLive(toni);
  });

  // ------------------------------------------------------------ how everyone plugs in
  await step('P1 Toni makes the band’s list and asks Marta', async () => {
    await openBandRider(toni);
    await toni.page.getByRole('group', { name: toni.t('More channels') }).filter({ visible: true }).getByRole('button', { name: toni.t('Talkback mic'), exact: true }).click();
    await onServer('the list is saved', () => [listOf().includes('x.talkback'), channels(MARTA)], [true, ['guitaramp']]);
    const row = await openRow(toni, MARTA);
    await row.getByRole('button', { name: toni.t('Ask {name}', { name: 'Marta' }), exact: true }).click();
    await onServer('asked', () => sql(`select 1 from band_plug_asks where user_id = '${MARTA}'`).length, 1);
    await expect(row).toContainText(toni.t('Asked. You can still choose for {name}.', { name: 'Marta' }));
  });
  await step('P2 Gian has her row open before she answers', async () => {
    await openBandRider(gian);
    await openRow(gian, MARTA);
  });
  await step('P3 Marta opens the notice and answers', async () => {
    await marta.reopen();
    await openNotice(marta, marta.t('{name} asks.', { name: 'Toni Reyes' }));
    await marta.shot('asked-how-she-plugs-in');
    const choice = marta.page.getByRole('radio', { name: new RegExp(`^${marta.t('Acoustic, DI')}`) }).filter({ visible: true }).first();
    if (!(await choice.isVisible().catch(() => false))) await openRow(marta, MARTA);
    await choice.click();
    await onServer('her answer', () => plugsOf(MARTA), [{ picks: ['acoustic'], by: 'self' }]);
    await onServer('the list follows', () => channels(MARTA), ['acousticguitar']);
  });
  await step('P4 Gian, who didn’t see it, picks another for her: her choice stays, and he is told', async () => {
    await plugRow(gian, MARTA).getByRole('radio', { name: new RegExp(`^${gian.t('Pedalboard or modeler, stereo')}`) }).click();
    await expect(gian.page.getByText(gian.t('{name} answered in the meantime: their choice stays.', { name: 'Marta' })).filter({ visible: true })).toBeVisible();
    expect(plugsOf(MARTA)).toEqual([{ picks: ['acoustic'], by: 'self' }]);
    expect(channels(MARTA)).toEqual(['acousticguitar']);
  });
  await step('P5 her channels taken off by hand: "Add to the list" puts her own choice back', async () => {
    takeOff(MARTA);
    await openBandRider(toni);
    await expect(plugRow(toni, MARTA)).toContainText(toni.t('NOT ON THE LIST'));
    const row = await openRow(toni, MARTA);
    await row.getByRole('button', { name: toni.t('Add to the list'), exact: true }).click();
    await onServer('back on the list', () => channels(MARTA), ['acousticguitar']);
    expect(plugsOf(MARTA)).toEqual([{ picks: ['acoustic'], by: 'self' }]);
    await expect(plugRow(toni, MARTA)).not.toContainText(toni.t('NOT ON THE LIST'));
  });
  await step('P6 Gian never chose: with his channels off, Toni picks another for him, and it goes on the list', async () => {
    takeOff(GIAN);
    await openBandRider(toni);
    await expect(plugRow(toni, GIAN)).toContainText(toni.t('NOT ON THE LIST'));
    const row = await openRow(toni, GIAN);
    await row.getByRole('radio', { name: new RegExp(`^${toni.t('DI and a mic on the amp')}`) }).click();
    await onServer('the other choice', () => [plugsOf(GIAN), channels(GIAN)], [[{ picks: ['both'], by: 'admin' }], ['bassamp', 'bassdi']]);
  });

  // ------------------------------------------------------------ two admins, one stage plot
  // A riser, a power drop, a stand and an in-ear pack are kept beside the plot (206).
  const plotHas = (kind: string) => sql(`select 1 from event_stage s, jsonb_array_elements(s.plots) p, jsonb_array_elements(p -> 'items' || coalesce(s.plot_extras -> (p ->> 'id'), '[]'::jsonb)) i where s.event_id = '${EVENT}' and i ->> 'kind' = '${kind}'`).length > 0;
  const editPlot = async (p: Person, add: string) => {
    await p.reopen();
    await openEvent(p, GIG);
    await openRiderStage(p);
    await p.page.getByRole('button', { name: p.t('Edit the stage plot'), exact: true }).filter({ visible: true }).first().click();
    await p.settle();
    await p.page.getByRole('group', { name: p.t('Add gear') }).getByRole('button', { name: p.t(add), exact: true }).click();
  };
  const savePlot = (p: Person) => p.page.getByRole('button', { name: p.t('SAVE PLOT'), exact: true }).filter({ visible: true }).first().click();
  for (const [n, first, second, choose, mine] of [
    ['S1', 'Riser', 'Power drop', 'Use mine', 'power'],
    ['S2', 'DI box', 'IEM pack', 'Keep theirs', 'iem'],
  ] as const) {
    await step(`${n} both edit the plot, Toni saves first, Gian is asked: ${choose}`, async () => {
      await editPlot(gian, second);
      await editPlot(toni, first);
      await savePlot(toni);
      const theirs = first === 'Riser' ? 'riser' : 'di';
      await onServer('Toni’s plot', () => plotHas(theirs), true);
      await savePlot(gian);
      const ask = gian.page.getByRole('dialog').filter({ hasText: gian.t('Your change is not saved yet. The stage on screen is the one saved now.') }).last();
      await expect(ask).toContainText('Toni');
      await ask.getByRole('button', { name: gian.t('See both'), exact: true }).click();
      await gian.shot('both-plots');
      await ask.getByRole('button', { name: gian.t(choose), exact: true }).click();
      await expect(ask).toHaveCount(0);
      await onServer('the plot that stays', () => [plotHas(mine), plotHas(theirs)], choose === 'Use mine' ? [true, false] : [false, true]);
    });
  }

  // ------------------------------------------------------------ the rider's PDF
  const pdfOf = async (p: Person, name: string) => {
    await p.reopen();
    await openEvent(p, GIG);
    await openRiderStage(p);
    const share = p.page.getByRole('button', { name: new RegExp(`^(${p.t('PDF')}|${p.t('SHARE RIDER PDF')})$`) }).filter({ visible: true }).first();
    await share.scrollIntoViewIfNeeded();
    const [file] = await Promise.all([p.page.waitForEvent('download', { timeout: 60_000 }), share.click()]);
    const path = `${OUT}${name}.pdf`;
    await file.saveAs(path);
    return pdfText(path);
  };
  await step('R1 Toni creates the gig’s rider with its requirements: his PDF has them', async () => {
    await toni.reopen();
    await openEvent(toni, GIG);
    await openRiderStage(toni);
    await btn(toni, 'CREATE RIDER').first().click();
    await onServer('the rider', () => sql(`select 1 from contracts where event_id = '${EVENT}' and type = 'rider'`).length, 1);
    asToni(`UPDATE contracts SET content = '${REQUIREMENTS}' WHERE event_id = '${EVENT}' AND type = 'rider';`);
    expect(await pdfOf(toni, 'rider-admin')).toContain('still water');
  });
  await step('R2 Marta’s PDF has none, and her page says so before she sends it', async () => {
    const text = await pdfOf(marta, 'rider-member');
    expect(text).toContain('Union Hall');
    expect(text).not.toContain('still water');
    await expect(marta.page.getByText(marta.t('Requirements & notes aren’t in your PDF. An admin’s PDF has them.')).filter({ visible: true }).first()).toBeVisible();
  });

  // ------------------------------------------------------------ one phone, two accounts
  await step('O1 Toni signs out and Marta signs in on the same phone: nothing of his is there', async () => {
    await toni.reopen();
    await openHub(toni);
    const out = btn(toni, new RegExp(`^${toni.t('Sign out')}`)).first();
    await out.scrollIntoViewIfNeeded();
    await out.click();
    await expect(btn(toni, 'Sign in').first()).toBeVisible({ timeout: 30_000 });
    // Signing out loads the app afresh: the form is typed into once that is over.
    await toni.page.waitForTimeout(3_000);
    await toni.settle();
    toni.who = 'marta-on-tonis-phone';
    await signIn(toni, 'marta@two.test');
    await toni.shot('home');
    const left = await toni.page.evaluate(() => Object.entries(localStorage).filter(([, v]) => v.includes('still water')).map(([k]) => k));
    note(`  - kept on the phone with the rider’s requirements in it: ${left.join(', ') || 'nothing'}`);
    await openHub(toni);
    await hubRow(toni, 'Riders & stage').click();
    await toni.settle();
    await expect(toni.page.getByTestId('band-riders').filter({ visible: true }).getByRole('button', { name: new RegExp(`^${toni.t('Band rider')}`) })).toHaveCount(0);
    const text = await pdfOf(toni, 'rider-after-switch');
    expect(text).not.toContain('still water');
    await expect(eventDetail(toni)).toBeVisible();
    await expect(songPage(toni)).toHaveCount(0);
    await expect(writing(toni)).toHaveCount(0);
  });

  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
