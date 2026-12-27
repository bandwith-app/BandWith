import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { escapeRe, openEvent } from '../support/flows';
import { hubRow, openHub } from '../support/hub';
import { backToSong, exitLive, expectSong, openSetlistView } from '../support/live';
import { openSong, openSongMenus, openSongOptions, pagePlay, playOnPage, songPage, turnTo } from '../support/songs';
import { asPerson, asToni, BAND, BAND_ID, diary, notices, onServer, person, sql, type Person } from './people';
import { closeInbox, openInbox, openNotice } from './sees';
import { addPages, addSounds, AUDIO, bandsSheet, chordsRead, CLICK, inEditor, openAdd, openFromSet, openPencil, openSet, openView, pad, PAGES, part, penDown, putChord, putSign, shiftKey, songState, starts, tapBar, tapWord, tool, toRepertoire, writeWords, writing } from './songDay';

/**
 * The songs of a band for a week. Leo (the admin) writes one, Marta (a member) makes it hers and sends
 * something back, and Gian only reads: what each of them has in front of them, with the app closed at the worst moment.
 */
const SONG = 'River Lamps';
const OLD = 'Paper Boats';
const WORDS = '# Verse 1\n[C]The river keeps the lamps\n[F]I walk it home with you\n# Chorus\n[G]Light the water, light the way';
const SET = 'Ferry week';
const REHEARSAL = 'Thursday run-through';
const GIG = 'Lamp Night';
const LIST = 'c0000000-0000-4000-8000-000000000040';
const GIAN = 'a0000000-0000-4000-8000-000000000002';
const TODAY = "(now() at time zone 'America/New_York')::date";
const LEO = 'a0000000-0000-4000-8000-000000000001';
const MARTA = 'a0000000-0000-4000-8000-000000000003';

interface Row { id: string; title: string; lyrics: string | null; chord_chart: { sections: { bars: { chords: string[]; cue?: string; phrase?: unknown }[] }[] } | null; band_marks: { signs?: { w: string; t?: string }[]; bars?: { cue?: string }[] } | null; audio_url: string | null; other_audio_url: string | null; backing_track: boolean; chart_url: string | null; key: string | null; bpm: number | null; status: string }
const songOf = (title: string, band = BAND_ID) => sql<Row>(`select * from songs where band_id = '${band}' and title = '${title}'`)[0] as Row | undefined;
/** The same song in Marta's own space. */
const hersOf = (title: string) => sql<Row>(`select s.* from songs s join bands b on b.id = s.band_id where b.personal_owner = '${MARTA}' and s.title = '${title}'`)[0] as Row | undefined;
const cuesOf = (s?: Row) => (s?.chord_chart?.sections ?? []).flatMap((x) => x.bars.map((b) => b.cue)).filter(Boolean);
const phrasesOf = (s?: Row) => (s?.chord_chart?.sections ?? []).flatMap((x) => x.bars.filter((b) => b.phrase)).length;
const pagesOf = (title: string) => sql<{ pages: unknown[]; starts: unknown; chart_ref: string }>(`select p.* from song_pages p join songs s on s.id = p.song_id where s.band_id = '${BAND_ID}' and s.title = '${title}'`)[0];
const marksOf = (user: string) => sql<{ mark: { k: string; a: string } }>(`select m.mark from song_personal_marks m join songs s on s.id = m.song_id where m.user_id = '${user}' and s.band_id = '${BAND_ID}' and s.title = '${SONG}'`).map((r) => r.mark.k).sort();
const told = (who: string, words: string) => sql<{ type: string; title: string; body: string }>(`select type, title, body from notifications where user_id = '${who}' and (title || ' ' || body) ilike '%${words}%' order by created_at`);
const visible = (p: Person, name: string | RegExp) => p.page.getByRole('button', { name: typeof name === 'string' ? p.t(name) : name, exact: typeof name === 'string' }).filter({ visible: true });
const places = (p: Person, name: string) => p.page.getByRole('tablist', { name: p.t('Whose songs') }).getByRole('tab', { name, exact: true });

async function openIt(p: Person, title: string, where: 'band' | 'mine' = 'band') {
  await toRepertoire(p);
  const tab = places(p, where === 'mine' ? p.t('My songs') : BAND);
  if (await tab.count()) await tab.click();
  await p.settle();
  await openSong(p, title);
}
/** Her own version saved while the band plays the song too: asked once if the band should have it. She says no; what goes to the band is proposed on its own. */
async function onlyMine(p: Person) {
  await expect(p.page.getByTestId('update-bands-sheet')).toBeVisible();
  await p.page.getByRole('button', { name: p.t('Only my version'), exact: true }).click();
  await expect(p.page.getByTestId('update-bands-sheet')).toHaveCount(0);
}
async function edit(p: Person, title: string, where: 'band' | 'mine' = 'band') {
  await openIt(p, title, where);
  await (await openSongOptions(p)).getByRole('button', { name: starts(p.t('Edit song')) }).first().click();
  await expect(writing(p)).toBeVisible();
  await p.settle();
}
const save = (p: Person) => inEditor(p, 'Save').click();
const saved = async (p: Person) => {
  await save(p);
  await expect(p.page.getByTestId('song-editor').filter({ visible: true })).toHaveCount(0, { timeout: 60_000 });
};
const chordsOn = async (p: Person) => {
  await openSongMenus(p);
  const chords = songPage(p).locator('[data-chords]').first();
  if ((await chords.getAttribute('aria-pressed')) === 'false') await chords.click();
  await p.settle();
};

const transport = (p: Person) => p.page.locator('[data-v2-transport]').filter({ visible: true }).last();
const big = (p: Person) => transport(p).locator('[data-state]');
const says = (p: Person, state: string, timeout = 15_000) => expect(big(p), `${p.who}'s big button`).toHaveAttribute('data-state', state, { timeout });
const liveBody = (p: Person) => p.page.locator('[data-stage-song-body]').filter({ visible: true }).first();
const liveChords = async (p: Person) => (await liveBody(p).locator('.bw-chord').filter({ visible: true }).allInnerTexts()).map((c) => c.trim());
const live = async (p: Person, title: string) => {
  await openEvent(p, title);
  await visible(p, 'Open Live').first().click();
  await p.settle();
};
/** The calls of an app from before 2.0, made as this person: its address, its key, its session. */
async function oldApp(p: Person) {
  const [r] = await Promise.all([p.page.waitForRequest((x) => x.url().includes(':54321/rest/') && !!x.headers().authorization, { timeout: 30_000 }), p.page.reload()]);
  const h = await r.allHeaders();
  const base = new URL(r.url()).origin;
  return async (method: string, path: string, body: unknown, more: Record<string, string> = {}) => {
    const file = body instanceof Uint8Array;
    const res = await fetch(`${base}${path}`, { method, headers: { apikey: h.apikey, authorization: h.authorization, 'content-type': 'application/json', prefer: 'return=representation', ...more }, body: file ? (body as unknown as BodyInit) : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}
/** How 1.1.0 saves a song: only the columns it changed, and only if nobody saved meanwhile. */
const oldSave = async (call: Awaited<ReturnType<typeof oldApp>>, title: string, fields: Record<string, unknown>) => {
  const { id, updated_at } = sql<{ id: string; updated_at: string }>(`select id, updated_at from songs where band_id = '${BAND_ID}' and title = '${title}'`)[0];
  return call('PATCH', `/rest/v1/songs?id=eq.${id}&updated_at=eq.${encodeURIComponent(updated_at)}&select=id,updated_at`, fields);
};

test('a song, from the admin who writes it to the member who makes it hers', async () => {
  test.setTimeout(2_400_000);
  asToni(`UPDATE band_members SET role = 'member' WHERE band_id = '${BAND_ID}' AND user_id = 'a0000000-0000-4000-8000-000000000002';`);
  const people: Person[] = [];
  const { step, failed, note } = diary(() => people);
  const { p: leo } = await person('leo', 'toni@two.test');
  const { p: marta } = await person('marta', 'marta@two.test');
  const { p: gian } = await person('gian', 'gian@two.test');
  people.push(leo, marta, gian);

  // ------------------------------------------------------------ 1. a song in the editor
  await step('W1 Leo writes a song: words, chords on them, two signs, a chart, a phrase', async () => {
    await openAdd(leo);
    await writing(leo).getByRole('textbox', { name: leo.t('Title'), exact: true }).fill(SONG);
    await writing(leo).locator('[data-editor-step="bpm"] input').first().fill('92');
    await writing(leo).getByLabel(leo.t('Key'), { exact: true }).first().selectOption('C');
    await writeWords(leo, WORDS);
    await putChord(leo, '2:3', 'Am');
    await putSign(leo, '1:3', 'Stop');
    await part(leo, 'chart');
    await inEditor(leo, 'From the chords on the words').click();
    await leo.settle();
    await writing(leo).locator('[data-cell="1:0"]').click();
    await leo.settle();
    await pad(leo).getByRole('button', { name: leo.t('Signs'), exact: true }).click();
    await pad(leo).getByRole('button', { name: leo.t('Build'), exact: true }).click();
    await leo.settle();
    await writing(leo).locator('[data-cell="0:0"]').click();
    await leo.settle();
    await pad(leo).getByRole('button', { name: leo.t('Phrase'), exact: true }).click();
    await expect(writing(leo).locator('[data-staff="ready"]')).toBeVisible();
    for (const k of ['C4', 'E4', 'G4']) await writing(leo).locator('[data-piano]').getByRole('button', { name: k, exact: true }).click();
    await leo.settle();
  });
  await step('W2 Save, and the app is closed at once: nothing is lost', async () => {
    await save(leo);
    await leo.reopen();
    // Either the band has it, or Add song brings it back whole. Never neither.
    await leo.page.waitForTimeout(3_000);
    if (!songOf(SONG)) {
      note('  - closed before the server had it: Add song must bring it back');
      await openAdd(leo);
      await expect(writing(leo).getByRole('textbox', { name: leo.t('Title'), exact: true })).toHaveValue(SONG);
      await leo.shot('new-song-kept');
      await saved(leo);
    } else {
      // It is in the band: Add song starts empty, it isn't offered a second time.
      await openAdd(leo);
      await expect(writing(leo).getByRole('textbox', { name: leo.t('Title'), exact: true })).toHaveValue('');
      await leo.shot('new-song-empty');
      await inEditor(leo, 'Close the editor').click();
    }
    await onServer('one song', () => sql(`select 1 from songs where band_id = '${BAND_ID}' and title = '${SONG}'`).length, 1);
    const s = songOf(SONG)!;
    expect(s.lyrics).toContain('[Am]home');
    expect(s.bpm).toBe(92);
    expect(cuesOf(s).sort()).toEqual(['Build', 'Stop']);
    expect(phrasesOf(s)).toBe(1);
  });
  await step('W3 the recording, the track beside it, a PDF and a photo; closed right after Save', async () => {
    await edit(leo, SONG);
    await addSounds(leo, AUDIO, CLICK);
    await addPages(leo, PAGES, 3);
    await leo.shot('files-in-the-editor');
    await save(leo);
    await leo.reopen();
    await leo.page.waitForTimeout(4_000);
    if (!songOf(SONG)?.audio_url || !pagesOf(SONG)) {
      // Picked files can't be kept on the phone: it must say so, and nothing half done is left on the song.
      note(`  - closed while the files went up: audio ${!!songOf(SONG)?.audio_url}, track ${!!songOf(SONG)?.other_audio_url}, pages ${!!pagesOf(SONG)}`);
      await edit(leo, SONG);
      await leo.shot('files-lost-on-close');
      await expect(writing(leo).locator('[data-kept-edit]')).toBeVisible();
      await part(leo, 'details');
      if (!songOf(SONG)?.audio_url) await addSounds(leo, AUDIO, CLICK);
      if (!pagesOf(SONG)) await addPages(leo, PAGES, 3);
      await saved(leo);
    }
    await onServer('both sounds', () => { const s = songOf(SONG)!; return [!!s.audio_url, !!s.other_audio_url, s.audio_url === s.other_audio_url, s.backing_track]; }, [true, true, false, true]);
    await onServer('three pages', () => pagesOf(SONG)?.pages.length, 3);
    expect(pagesOf(SONG).chart_ref).toBe(songOf(SONG)!.chart_url);
    // What was there before the files is still there.
    expect(cuesOf(songOf(SONG)).sort()).toEqual(['Build', 'Stop']);
    expect(phrasesOf(songOf(SONG))).toBe(1);
  });
  await step('W4 Marta has it all on her phone', async () => {
    await marta.reopen();
    await openIt(marta, SONG);
    await chordsOn(marta);
    const words = songPage(marta);
    await expect(words).toContainText('keeps');
    await expect(words.locator('[data-song-over="words"] [data-cue]').filter({ hasText: 'Stop' })).toBeVisible();
    await marta.shot('marta-words');
    await openView(marta, 'Chart');
    await expect(words.locator('[data-cue]').filter({ hasText: 'Build', visible: true }).first()).toBeVisible();
    await expect(words.locator('[data-phrase] [data-staff="ready"]').first()).toBeVisible({ timeout: 30_000 });
    await marta.shot('marta-chart');
    await openView(marta, 'Score');
    const read = words.getByTestId('score-pages');
    await expect(read.locator('[data-paper-page]')).toHaveCount(3);
    await expect(read.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
    await playOnPage(marta);
    await expect(read.locator('[data-lit]').first()).toBeVisible();
    await marta.shot('marta-pages-playing');
  });
  await step('W5 Marta and Gian are told once of each thing', async () => {
    // A new song waits a couple of minutes for others with it (337): those minutes are over.
    asToni(`RESET ROLE; UPDATE song_notice_queue SET first_at = first_at - interval '3 minutes', queued_at = queued_at - interval '3 minutes'; SELECT bw_song_notice_flush();`);
    for (const id of [MARTA, GIAN]) await onServer('the new song, once', () => told(id, SONG).filter((n) => n.type === 'song_added').length, 1, 70_000);
    expect(sql(`select 1 from song_notice_queue`), 'nothing left to tell').toEqual([]);
    for (const [p, id] of [[marta, MARTA], [gian, GIAN]] as const) {
      const all = told(id, SONG);
      note(`  - ${p.who}: ${all.map((n) => `${n.type} "${n.title}" "${n.body}"`).join(' // ') || 'nothing'}`);
      const lines = all.map((n) => `${n.type} ${n.title} ${n.body}`);
      expect(new Set(lines).size, lines.join('\n')).toBe(lines.length);
      // Off the song's page: the Inbox opens from Home.
      await p.reopen();
      await openInbox(p);
      await p.shot(`${p.who}-inbox-after-the-song`);
      await closeInbox(p);
    }
    expect(told(LEO, SONG), 'nobody is told of what they did').toEqual([]);
  });

  // ------------------------------------------------------------ 2. Marta's own signs on it
  await step('M1 Marta: her key, her marks on the words and on a bar, a note', async () => {
    await marta.reopen();
    await openIt(marta, SONG);
    await chordsOn(marta);
    await shiftKey(marta, 2);
    await marta.shot('marta-key-up');
    await openPencil(marta);
    await tool(marta, 'breath');
    await tapWord(marta, 'river');
    await tool(marta, 'circle');
    await tapWord(marta, 'home');
    await tool(marta, 'text');
    await tapWord(marta, 'water');
    await marta.page.getByLabel(marta.t('What to write')).fill('head voice');
    await marta.page.getByRole('button', { name: marta.t('Write'), exact: true }).click();
    await marta.settle();
    await marta.shot('marta-marks-on-words');
    await visible(marta, 'Write a note on the whole song').click();
    await marta.page.getByRole('textbox', { name: marta.t('My note'), exact: true }).fill('Come in after the drums');
    await visible(marta, 'Save note').click();
    await marta.settle();
    await onServer('her note', () => sql(`select body from song_personal_notes where user_id = '${MARTA}'`), [{ body: 'Come in after the drums' }]);
    await penDown(marta);
    await openView(marta, 'Chart');
    await openPencil(marta);
    await tool(marta, 'hold');
    await tapBar(marta, '1:0');
    await marta.shot('marta-marks-on-bars');
    // The app closed with the pencil still in hand, right after the stroke.
    await marta.reopen();
    await onServer('her four marks', () => marksOf(MARTA), ['breath', 'circle', 'hold', 'text']);
  });
  await step('M2 her second device has them; her key stays on the first', async () => {
    const { p: two, close } = await person('marta2', 'marta@two.test', { size: [744, 1133] });
    people.push(two);
    try {
      await openIt(two, SONG);
      const mine = songPage(two).locator('[data-my-marks]');
      await openView(two, 'Lyrics');
      await expect(mine.filter({ visible: true }).first()).toBeAttached({ timeout: 20_000 });
      await expect(songPage(two)).toContainText('Come in after the drums');
      await two.shot('second-device-words');
      await openView(two, 'Chart');
      await expect(mine.first()).toBeAttached();
      await two.shot('second-device-chart');
    } finally {
      people.pop();
      await close();
    }
  });
  await step('M3 nobody else sees any of it', async () => {
    for (const p of [leo, gian]) {
      await p.reopen();
      await openIt(p, SONG);
      await expect(songPage(p)).toContainText('keeps');
      await expect(songPage(p).locator('[data-my-marks] path, [data-my-marks] text')).toHaveCount(0);
      await expect(songPage(p)).not.toContainText('Come in after the drums');
      await expect(songPage(p)).not.toContainText('head voice');
      await p.shot(`${p.who}-sees-no-marks`);
    }
    // Asked as the server would answer them, not only as the page shows.
    asPerson('toni@two.test', `SET LOCAL ROLE authenticated; DO $$ BEGIN IF EXISTS (SELECT 1 FROM song_personal_marks) OR EXISTS (SELECT 1 FROM song_personal_notes) THEN RAISE EXCEPTION 'the admin reads her marks'; END IF; END $$;`);
  });

  // ------------------------------------------------------------ 3. her version, and the band's
  await step('V1 Marta takes the song into My songs, with what she wrote on it', async () => {
    await marta.reopen();
    await openIt(marta, SONG);
    await (await openSongOptions(marta)).getByRole('button', { name: starts(marta.t('Make my version')) }).click();
    await expect(marta.page.getByText(marta.t('Your version is in My songs'), { exact: true })).toBeVisible();
    await expect(songState(marta)).toContainText(marta.t('Same as {band}', { band: BAND }));
    // It opened in place: her marks, her note and her key are on it at once.
    await expect(songPage(marta).locator('[data-my-marks] path').first()).toBeAttached();
    await expect(songPage(marta)).toContainText('Come in after the drums');
    await chordsOn(marta);
    expect((await chordsRead(marta))[0], 'the key she reads it in').toBe('D');
    await marta.shot('in-my-songs');
  });
  await step('V2 she changes a chord and a sign: only hers changes', async () => {
    await edit(marta, SONG, 'mine');
    await putChord(marta, '2:4', 'Dm');
    await part(marta, 'chart');
    await writing(marta).locator('[data-cell="1:0"]').click();
    await marta.settle();
    await pad(marta).getByRole('button', { name: marta.t('Signs'), exact: true }).click();
    await pad(marta).getByRole('button', { name: marta.t('Build'), exact: true }).click();
    await pad(marta).getByRole('button', { name: marta.t('Soft'), exact: true }).click();
    await marta.shot('her-changes');
    await saved(marta);
    await onServer('hers', () => { const s = hersOf(SONG); return [s?.lyrics?.includes('[Dm]with'), cuesOf(s).includes('Soft')]; }, [true, true]);
    expect(songOf(SONG)!.lyrics).not.toContain('[Dm]');
    expect(cuesOf(songOf(SONG)).sort()).toEqual(['Build', 'Stop']);
    await expect(songState(marta)).toContainText(marta.t('Changed by you'));
    await onlyMine(marta);
  });
  await step('V3 she proposes it, and the app is closed on the button', async () => {
    await songState(marta).click();
    await marta.settle();
    await marta.shot('what-she-changed');
    await bandsSheet(marta).getByRole('textbox').first().fill('Softer into the chorus?');
    await bandsSheet(marta).getByRole('button', { name: marta.t('Suggest to {band}', { band: BAND }), exact: true }).click();
    await marta.reopen();
    await marta.page.waitForTimeout(3_000);
    await openIt(marta, SONG, 'mine');
    const waits = songState(marta).filter({ hasText: marta.t('Waiting for {band}', { band: BAND }) });
    if (!(await waits.isVisible().catch(() => false)) && !sql(`select 1 from song_suggestions where kind = 'version'`).length) {
      note('  - closed before it went: she proposes it again');
      await songState(marta).click();
      await marta.settle();
      await bandsSheet(marta).getByRole('button', { name: marta.t('Suggest to {band}', { band: BAND }), exact: true }).click();
    }
    await expect(waits).toBeVisible({ timeout: 20_000 });
    await onServer('one proposal', () => sql(`select status from song_suggestions where kind = 'version'`), [{ status: 'pending' }]);
  });
  let before: number[] = [];
  await step('V4 Leo is told once, compares and takes it; Gian is not asked', async () => {
    before = [MARTA, GIAN].map((id) => told(id, SONG).length);
    await onServer('told once', () => told(LEO, SONG).map((n) => n.type), ['song_suggestion']);
    expect(sql(`select 1 from notifications where type = 'song_suggestion' and user_id <> '${LEO}'`)).toHaveLength(0);
    // Off the song's page he was reading: the notice is opened from Home.
    await leo.reopen();
    await openNotice(leo, new RegExp(escapeRe(SONG), 'i'));
    const review = leo.page.getByTestId('version-review');
    await expect(review).toBeVisible({ timeout: 20_000 });
    await expect(leo.page.getByText('Softer into the chorus?').first()).toBeVisible();
    await leo.shot('leo-compares');
    await leo.page.getByTestId('version-answer').getByRole('button', { name: /^Accept / }).click();
    await expect(leo.page.getByText(leo.t('The band now has {name}’s version.', { name: 'Marta Cole' })).or(leo.page.getByText(leo.t('The band now has {name}’s version.', { name: 'Marta' }))).first()).toBeVisible({ timeout: 20_000 });
    await onServer('the band’s', () => { const s = songOf(SONG)!; return [s.lyrics?.includes('[Dm]with'), cuesOf(s).includes('Soft'), cuesOf(s).includes('Stop'), phrasesOf(s)]; }, [true, true, true, 1]);
    // What a proposal never touches.
    expect(pagesOf(SONG).pages).toHaveLength(3);
    expect(!!songOf(SONG)!.audio_url && !!songOf(SONG)!.other_audio_url).toBe(true);
  });
  await step('V5 Gian has it, Marta reads that the band has her version', async () => {
    await gian.reopen();
    await openIt(gian, SONG);
    await chordsOn(gian);
    await expect(songPage(gian)).toContainText('Dm');
    await expect(songPage(gian).locator('[data-cue]').filter({ hasText: 'Soft' }).first()).toBeAttached();
    await marta.reopen();
    await openIt(marta, SONG, 'mine');
    await expect(songState(marta)).toContainText(marta.t('{band} has your version', { band: BAND }));
    for (const [who, id] of [['marta', MARTA], ['gian', GIAN]] as const) note(`  - ${who}: ${told(id, SONG).map((n) => `${n.type} "${n.title}" "${n.body}"`).join(' // ')}`);
    // One notice each: hers says it was accepted, his that the song changed.
    expect([MARTA, GIAN].map((id, i) => told(id, SONG).slice(before[i]).map((n) => n.type))).toEqual([['song_suggestion_reviewed'], ['song_updated']]);
  });
  await step('V6 a sign on a word of hers stays hers, when the band changes the song after', async () => {
    await marta.reopen();
    await openIt(marta, OLD);
    await (await openSongOptions(marta)).getByRole('button', { name: starts(marta.t('Make my version')) }).click();
    await expect(marta.page.getByText(marta.t('Your version is in My songs'), { exact: true })).toBeVisible();
    await edit(marta, OLD, 'mine');
    await part(marta, 'words');
    await putSign(marta, '1:1', 'Soft');
    await saved(marta);
    await onServer('her sign', () => hersOf(OLD)?.band_marks?.signs?.map((x) => x.t), ['Soft']);
    expect(songOf(OLD)!.band_marks?.signs ?? []).toEqual([]);

    await leo.reopen();
    await edit(leo, OLD);
    await part(leo, 'words');
    await putChord(leo, '2:1', 'Em');
    await putSign(leo, '2:2', 'Build');
    await saved(leo);
    await onServer('the band’s', () => [songOf(OLD)!.lyrics?.includes('[Em]line'), songOf(OLD)!.band_marks?.signs?.map((x) => x.t)], [true, ['Build']]);

    await marta.reopen();
    await openIt(marta, OLD, 'mine');
    await expect(songState(marta)).toContainText(marta.t('{band} changed it', { band: BAND }));
    await songState(marta).click();
    await marta.settle();
    await marta.shot('the-band-changed-it');
    await bandsSheet(marta).getByRole('button', { name: marta.t('Take their change'), exact: true }).click();
    await expect(bandsSheet(marta)).toHaveCount(0);
    await onServer('their chord, her sign', () => [hersOf(OLD)?.lyrics?.includes('[Em]line'), hersOf(OLD)?.band_marks?.signs?.map((x) => x.t)], [true, ['Soft']]);
    await expect(songState(marta)).toContainText(marta.t('Same as {band}', { band: BAND }));
    await expect(songPage(marta).locator('[data-cue]').filter({ hasText: 'Soft' }).first()).toBeVisible();
  });

  // ------------------------------------------------------------ 4. a setlist, in another key only there
  await step('L1 the song is in D in this setlist only: Leo sets it, the others read it there', async () => {
    asToni(`
      INSERT INTO setlists (id, band_id, name, created_by) VALUES ('${LIST}', '${BAND_ID}', '${SET}', auth.uid());
      INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) SELECT '${LIST}', s.id, w.n, 1 FROM songs s JOIN unnest(ARRAY['${SONG}', 'Slow Avenue', '${OLD}']) WITH ORDINALITY w(t, n) ON w.t = s.title WHERE s.band_id = '${BAND_ID}';
      INSERT INTO events (id, band_id, title, event_type, event_date, start_time, end_time, status, setlist_id, created_by) VALUES
        ('e0000000-0000-4000-8000-000000000040', '${BAND_ID}', '${REHEARSAL}', 'rehearsal', ${TODAY}, '18:00', '20:00', 'confirmed', '${LIST}', auth.uid()),
        ('e0000000-0000-4000-8000-000000000041', '${BAND_ID}', '${GIG}', 'gig', ${TODAY}, '21:00', '23:30', 'confirmed', '${LIST}', auth.uid());
      INSERT INTO event_members (event_id, user_id, status) SELECT e.id, m.user_id, 'confirmed' FROM events e JOIN band_members m ON m.band_id = e.band_id WHERE e.title IN ('${REHEARSAL}', '${GIG}')
        ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'confirmed';`);
    await leo.reopen();
    await openSet(leo, SET);
    await leo.page.locator('[data-set-key]').first().click();
    const sheet = leo.page.getByRole('dialog', { name: leo.t('Key in this setlist') });
    for (let i = 0; i < 2; i++) await sheet.getByRole('button', { name: leo.t('Transpose up a semitone') }).click();
    await leo.shot('key-in-this-setlist');
    await sheet.getByRole('button', { name: leo.t('Done'), exact: true }).click();
    // Closed right after Done.
    await leo.reopen();
    await onServer('D there, C on the song', () => [sql<{ key: string }>(`select key from setlist_songs where setlist_id = '${LIST}' and position = 1`)[0].key, songOf(SONG)!.key], ['D', 'C']);
    await gian.reopen();
    await openSet(gian, SET);
    await gian.shot('gian-setlist');
    await openFromSet(gian, SONG);
    await chordsOn(gian);
    expect((await chordsRead(gian))[0]).toBe('D');
    await gian.shot('gian-in-d');
    await gian.reopen();
    await openIt(gian, SONG);
    await chordsOn(gian);
    expect((await chordsRead(gian))[0], 'from the Repertoire it is in its own key').toBe('C');
    // Marta moved it two semitones for herself: on top of the setlist's.
    await marta.reopen();
    await openSet(marta, SET);
    await openFromSet(marta, SONG);
    await chordsOn(marta);
    expect((await chordsRead(marta))[0]).toBe('E');
    await marta.shot('marta-in-e');
  });
  await step('L2 Marta plays the setlist at home: next, previous; a song with no recording starts with the count', async () => {
    await marta.reopen();
    await openSet(marta, SET);
    await visible(marta, 'Play setlist').click();
    const at = songPage(marta).locator('[data-set-place]').first();
    await expect(at).toContainText('1');
    await openSongMenus(marta);
    await expect(pagePlay(marta)).toHaveAttribute('data-play', 'playing', { timeout: 25_000 });
    await marta.shot('setlist-playing');
    await turnTo(marta, 1).click();
    await expect(at).toContainText('2');
    await expect(songPage(marta).locator('h1').first()).toContainText(/Slow Avenue/i);
    await expect(songPage(marta).locator('[data-song-count]').filter({ visible: true }).first()).toBeVisible({ timeout: 10_000 });
    await marta.shot('the-count');
    await expect(songPage(marta).locator('[data-song-count]')).toHaveCount(0, { timeout: 25_000 });
    await openSongMenus(marta);
    await turnTo(marta, -1).click();
    await expect(at).toContainText('1');
  });
  // ------------------------------------------------------------ 5. no signal all through the rehearsal
  await step('N1 Marta has no signal: the app opened again, the rehearsal, Live, her marks and her key', async () => {
    await marta.offline(true);
    await marta.reopen();
    await live(marta, REHEARSAL);
    await expectSong(marta.page, SONG);
    await expect(liveBody(marta)).toContainText('keeps');
    await expect(marta.page.locator('[data-my-marks] path').first()).toBeAttached();
    expect((await liveChords(marta))[0]).toBe('E');
    await marta.shot('rehearsal-no-signal');
    // The others rehearse.
    for (const p of [leo, gian]) {
      await p.reopen();
      await live(p, REHEARSAL);
      await expectSong(p.page, SONG);
    }
    await leo.shot('rehearsal-leo');
    // She turns the songs by herself.
    await transport(marta).getByRole('button').last().click();
    await expectSong(marta.page, 'Slow Avenue');
    await marta.shot('second-song-no-signal');
    for (const p of [leo, gian, marta]) await exitLive(p);
  });
  await step('N2 she goes on writing with no signal, and closes the app', async () => {
    await marta.reopen();
    await openIt(marta, SONG);
    await openView(marta, 'Lyrics');
    await openPencil(marta);
    await tool(marta, 'circle');
    await tapWord(marta, 'keeps');
    await penDown(marta);
    // Her note of before is here with no signal, in no saved gig either: she changes it.
    await visible(marta, 'My note: Come in after the drums').click();
    await marta.page.getByRole('textbox', { name: marta.t('My note'), exact: true }).fill('Slower than the recording');
    await visible(marta, 'Save note').click();
    await marta.settle();
    // Her own song too: a chord of hers.
    await edit(marta, SONG, 'mine');
    await putChord(marta, '4:1', 'Em');
    await save(marta);
    await marta.settle();
    // The question comes with no signal too: the band's song is on this device to compare with.
    await marta.shot('mine-saved-no-signal');
    await onlyMine(marta);
    await marta.reopen();
    await openIt(marta, SONG);
    await expect(songPage(marta)).toContainText('Slower than the recording');
    await openIt(marta, SONG, 'mine');
    await chordsOn(marta);
    expect(await chordsRead(marta), 'her chord is there with no signal, in the key she reads').toContainEqual(expect.stringMatching(/^F\s*[#♯]\s*m$/));
    await marta.shot('all-there-no-signal');
    expect(marksOf(MARTA)).toHaveLength(4);
    expect(hersOf(SONG)!.lyrics).not.toContain('[Em]');
  });
  await step('N3 the signal is back: each thing goes out once', async () => {
    const herNotes = () => sql(`select n.body from song_personal_notes n join songs s on s.id = n.song_id where n.user_id = '${MARTA}' and s.band_id = '${BAND_ID}'`);
    await marta.offline(false);
    await onServer('five marks', () => marksOf(MARTA), ['breath', 'circle', 'circle', 'hold', 'text'], 60_000);
    await onServer('her note, changed and still one', herNotes, [{ body: 'Slower than the recording' }], 60_000);
    await onServer('her chord', () => hersOf(SONG)?.lyrics?.includes('[Em]the'), true, 60_000);
    await marta.page.waitForTimeout(8_000);
    await marta.reopen();
    await marta.page.waitForTimeout(4_000);
    expect(marksOf(MARTA)).toHaveLength(5);
    expect(herNotes()).toEqual([{ body: 'Slower than the recording' }]);
    expect(songOf(SONG)!.lyrics, 'the band’s song is not touched').not.toContain('[Em]the');
  });
  // ------------------------------------------------------------ 4, the gig: Live on three screens
  await step('G1 the gig: Leo leads in D, Marta reads E, a tablet has NOW and NEXT in the key of its words', async () => {
    const { p: tablet, close } = await person('gian-tablet', 'gian@two.test', { size: [1194, 834] });
    people.push(tablet);
    try {
      for (const p of [leo, marta, tablet]) {
        await p.reopen();
        await live(p, GIG);
        await expectSong(p.page, SONG);
      }
      expect((await liveChords(leo))[0], 'Leo').toBe('D');
      expect((await liveChords(marta))[0], 'Marta').toBe('E');
      await expect(marta.page.getByText(`${marta.t('My key')} E`).filter({ visible: true }).first()).toBeVisible();
      await expect(marta.page.locator('[data-my-marks] path').first()).toBeAttached();
      await expect(tablet.page.locator('[data-v2-now-next]').filter({ visible: true }).first()).toContainText('D');
      await says(leo, 'play');
      await says(marta, 'following');
      await big(leo).click();
      await says(leo, 'stop', 25_000);
      const nowOn = async () => ({
        words: (await tablet.page.locator('[data-follow-chord="now"] .bw-chord').filter({ visible: true }).first().innerText({ timeout: 1_000 }).catch(() => '')).trim(),
        big: ((await tablet.page.locator('[data-v2-now-next] [aria-label^="Now:"]').filter({ visible: true }).first().getAttribute('aria-label', { timeout: 1_000 }).catch(() => '')) ?? '').replace('Now: ', '').trim(),
      });
      await expect.poll(async () => { const n = await nowOn(); return !!n.words && n.words === n.big && ['D', 'G', 'Bm', 'Em', 'A'].includes(n.big); }, { timeout: 30_000, message: 'NOW is the chord lit over the words' }).toBe(true);
      for (const p of [leo, marta, tablet]) await p.shot(`${p.who}-live-playing`);
      await big(leo).click();
      await says(leo, 'play');
      // The next song, for everybody; in its own key.
      await transport(leo).getByRole('button').last().click();
      for (const p of [leo, marta, tablet]) await expectSong(p.page, 'Slow Avenue');
      expect((await liveChords(leo))[0]).toBe('G');
      await openSetlistView(leo);
      await leo.shot('setlist-in-live');
      await backToSong(leo);
      for (const p of [leo, marta, tablet]) await exitLive(p);
    } finally {
      people.pop();
      await close();
    }
  });
  // ------------------------------------------------------------ 6. a suggested song with a PDF
  const NEW = 'Harbor Signal';
  await step('P1 Gian suggests a song with a PDF from an app that isn’t updated; Leo is told once', async () => {
    await gian.reopen();
    const call = await oldApp(gian);
    const path = `${BAND_ID}/suggestions/${GIAN}/chart/00000000-aaaa-4000-8000-000000000001-harbor-signal.pdf`;
    const up = await call('POST', `/storage/v1/object/song-files/${path}`, new Uint8Array(readFileSync(PAGES[0])), { 'content-type': 'application/pdf', 'cache-control': 'max-age=3600', 'x-upsert': 'false' });
    expect(up.status, JSON.stringify(up.body)).toBe(200);
    const made = await call('POST', '/rest/v1/songs?select=*', { band_id: BAND_ID, title: NEW, artist: 'The Test Pair', lyrics: '# Verse 1\n[C]Signal on the harbor\n# Chorus\n[F]Turn the light around', chart_url: `sb://song-files/${path}`, status: 'suggested', priority: 'medium', source: 'manual', added_by: GIAN });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    await onServer('Leo is told', () => told(LEO, NEW).map((n) => n.type), ['song_suggestion']);
  });
  await step('P2 Leo adds a photo to it and makes it Ready: the three pages are still there, for everybody', async () => {
    await leo.reopen();
    await edit(leo, NEW);
    await part(leo, 'details');
    await expect(writing(leo).getByTestId('slot-score').locator('[data-page]')).toHaveCount(2, { timeout: 30_000 });
    await addPages(leo, [PAGES[1]], 3);
    await leo.shot('pages-on-a-suggestion');
    await saved(leo);
    await onServer('three pages', () => pagesOf(NEW)?.pages.length, 3);
    const options = await openSongOptions(leo);
    await options.locator('[data-status-chip]').click();
    await leo.settle();
    await leo.shot('status-of-a-suggestion');
    await options.getByRole('tablist', { name: leo.t('Status') }).getByRole('tab', { name: leo.t('Ready'), exact: true }).click();
    await leo.settle();
    await onServer('in the band, its file in the band’s own folder, its pages with it', () => {
      const s = songOf(NEW)!;
      const p = pagesOf(NEW);
      return [s.status, !!s.chart_url && !s.chart_url.includes('/suggestions/'), p?.pages.length, p?.chart_ref === s.chart_url, !!p?.starts];
    }, ['ready', true, 3, true, true], 60_000);
    for (const p of [leo, marta, gian]) {
      await p.reopen();
      await openIt(p, NEW);
      await openView(p, 'Score');
      await expect(songPage(p).locator('[data-paper-page]')).toHaveCount(3);
      await expect(songPage(p).locator('[data-paper-page]').last().locator('canvas, img').first()).toBeAttached({ timeout: 30_000 });
      await p.shot(`${p.who}-pages-after-ready`);
    }
    await onServer('Gian hears it once', () => told(GIAN, NEW).map((n) => n.type), ['song_suggestion_reviewed']);
  });
  // ------------------------------------------------------------ 7. Marta leaves, and comes back
  await step('E1 Marta sends one more change and leaves the band: hers stays, the band’s files go', async () => {
    await marta.reopen();
    await openIt(marta, SONG, 'mine');
    await songState(marta).click();
    await marta.settle();
    await bandsSheet(marta).getByRole('button', { name: marta.t('Suggest to {band}', { band: BAND }), exact: true }).click();
    await onServer('waiting', () => sql(`select 1 from song_suggestions where kind = 'version' and status = 'pending'`).length, 1);
    await marta.reopen();
    await openHub(marta);
    await hubRow(marta, 'Members').click();
    await marta.settle();
    await marta.page.getByText('Marta Cole').filter({ visible: true }).first().click();
    await marta.settle();
    await visible(marta, 'Leave band').last().click();
    const ask = marta.page.getByRole('dialog').filter({ hasText: marta.t('Leave {band}?', { band: BAND }) }).last();
    await expect(ask).toBeVisible();
    await marta.shot('leave');
    await ask.getByRole('button', { name: marta.t('Leave band'), exact: true }).click();
    await onServer('she is out', () => sql(`select 1 from band_members where band_id = '${BAND_ID}' and user_id = '${MARTA}'`).length, 0);
    await onServer('what was waiting is taken back', () => sql(`select 1 from song_suggestions where status = 'pending'`).length, 0);
    const hers = hersOf(SONG)!;
    expect(hers.lyrics).toContain('[Em]the');
    expect(cuesOf(hers)).toContain('Soft');
    expect([hers.audio_url, hers.other_audio_url, hers.chart_url], 'the band’s files are not hers').toEqual([null, null, null]);
    const onHers = sql(`select 1 from song_personal_marks where song_id = '${hers.id}'`).length;
    note(`  - her marks left on the band's song: ${marksOf(MARTA).length}; on hers: ${onHers}`);
    expect(onHers).toBe(4);
    // Told at once, on her own Home; at the next opening the line is gone and Home stays.
    const gone = marta.t('You’re no longer in {band}. Your own songs are still here; the band’s recordings and scores aren’t.', { band: BAND });
    await expect(marta.page.getByText(gone).filter({ visible: true }).first()).toBeVisible();
    await marta.shot('left-the-band');
  });
  await step('E2 in no band now, her songs are still hers, and say what is gone', async () => {
    await marta.reopen();
    await expect(marta.page.getByRole('heading', { name: marta.t('How do you start?') })).toHaveCount(0);
    await marta.shot('home-with-no-band');
    await marta.page.getByRole('button', { name: new RegExp(`^${marta.t('My songs')}`) }).filter({ visible: true }).first().click();
    await marta.settle();
    await marta.shot('repertoire-with-no-band');
    const tab = places(marta, marta.t('My songs'));
    if (await tab.count()) await tab.click();
    await marta.settle();
    await expect(marta.page.getByTestId('rep-song-row').filter({ visible: true })).toHaveCount(2);
    await openSong(marta, SONG);
    await chordsOn(marta);
    await expect(songState(marta)).toContainText(marta.t('From {band}', { band: BAND }));
    expect(await chordsRead(marta)).toContainEqual(expect.stringMatching(/^F\s*[#♯]\s*m$/));
    await expect(songPage(marta).locator('[data-my-marks] path').first()).toBeAttached();
    await marta.shot('her-song-with-no-band');
    await openSongMenus(marta);
    await expect(songPage(marta).getByRole('tab', { name: marta.t('Score'), exact: true })).toHaveCount(0);
    await songState(marta).click();
    await marta.settle();
    await expect(bandsSheet(marta)).toContainText(marta.t('You’re no longer in this band'));
    await marta.shot('no-longer-in-this-band');
  });
  await step('E3 she joins again: the same songs, the files are back, nothing twice', async () => {
    const token = 'b0000000-aaaa-4000-8000-000000000040';
    asToni(`INSERT INTO band_invitations (band_id, email, role, status, token, invited_by, invitee_name, invitee_instrument, expires_at) VALUES ('${BAND_ID}', 'marta@two.test', 'member', 'pending', '${token}', auth.uid(), 'Marta Cole', 'Vocals', now() + interval '6 days');`);
    await marta.page.goto(`/?invite=${token}`);
    const join = visible(marta, 'Accept & continue').or(visible(marta, marta.t('Join {band}', { band: BAND }))).or(visible(marta, 'Join band')).first();
    await expect(join).toBeVisible({ timeout: 30_000 });
    await marta.shot('invited-again');
    await join.click();
    await onServer('she is in', () => sql(`select 1 from band_members where band_id = '${BAND_ID}' and user_id = '${MARTA}'`).length, 1);
    await marta.reopen();
    await openIt(marta, SONG, 'mine');
    await expect(songState(marta)).toContainText(marta.t('Changed by you'));
    await openView(marta, 'Score');
    await expect(songPage(marta).locator('[data-paper-page]')).toHaveCount(3);
    await openView(marta, 'Lyrics');
    await playOnPage(marta);
    await marta.shot('files-are-back');
    expect(sql(`select s.title from songs s join bands b on b.id = s.band_id where b.personal_owner = '${MARTA}' group by 1 having count(*) > 1`)).toEqual([]);
    await openIt(marta, SONG);
    await marta.shot('the-bands-song-again');
    note(`  - her marks on the band's song after joining again: ${marksOf(MARTA).length}`);
  });
  // ------------------------------------------------------------ 8. an app that isn't updated
  await step('O1 the old app saves new words over a sign: the sign is kept, on no other word, and Leo is told in the editor', async () => {
    await leo.reopen();
    const call = await oldApp(leo);
    const was = songOf(OLD)!;
    const r = await oldSave(call, OLD, { lyrics: was.lyrics!.replace(/\n[^\n]*$/, '\n[D]Nobody knows this [G]one') });
    expect([r.status, r.body?.length]).toEqual([200, 1]);
    expect(songOf(OLD)!.band_marks?.signs?.map((x) => x.t), 'still in the database').toEqual(['Build']);
    await leo.reopen();
    await openIt(leo, OLD);
    await expect(songPage(leo)).toContainText('Nobody knows');
    await expect(songPage(leo).locator('[data-cue]').filter({ hasText: 'Build', visible: true })).toHaveCount(0);
    await edit(leo, OLD);
    await part(leo, 'words');
    await expect(writing(leo).getByText(leo.t('1 mark lost its word: the lyrics changed.'))).toBeVisible();
    await leo.shot('a-sign-that-lost-its-word');
  });
  await step('O2 the old app saves the chart without its signs: they are back when 2.0 opens it', async () => {
    await leo.reopen();
    const call = await oldApp(leo);
    const chart = structuredClone(songOf(SONG)!.chord_chart!) as unknown as { sections: { bars: Record<string, unknown>[] }[] };
    for (const s of chart.sections) for (const b of s.bars) for (const k of ['cue', 'cues', 'times', 'fermata']) delete b[k];
    const r = await oldSave(call, SONG, { chord_chart: chart });
    expect([r.status, r.body?.length]).toEqual([200, 1]);
    for (const p of [leo, gian]) {
      await p.reopen();
      await openIt(p, SONG);
      await openView(p, 'Chart');
      for (const sign of ['Stop', 'Soft']) await expect(songPage(p).locator('[data-cue]').filter({ hasText: sign, visible: true }).first(), `${p.who}: ${sign}`).toBeVisible();
      await expect(songPage(p).locator('[data-cue]').filter({ hasText: 'Build', visible: true })).toHaveCount(0);
      await expect(songPage(p).locator('[data-phrase]').first()).toBeVisible();
      await p.shot(`${p.who}-signs-back`);
    }
  });
  await step('O3 the old app can’t put a file in the place of two: refused whole, and said', async () => {
    await leo.reopen();
    const call = await oldApp(leo);
    const was = songOf(SONG)!;
    const r = await oldSave(call, SONG, { audio_url: 'https://example.com/another.mp3', title: SONG });
    expect(r.status, JSON.stringify(r.body)).toBe(403);
    expect(JSON.stringify(r.body)).toContain('BW_FILE_IN_USE');
    expect([songOf(SONG)!.audio_url, songOf(SONG)!.other_audio_url]).toEqual([was.audio_url, was.other_audio_url]);
    // What it changes besides the files goes on.
    const words = await call('POST', '/rest/v1/rpc/bw_save_song_lyrics', { p_song_id: was.id, p_lyrics: was.lyrics!.replace('light the way', 'light our way'), p_expected: was.lyrics });
    expect(words.status, JSON.stringify(words.body)).toBe(200);
    expect(songOf(SONG)!.lyrics).toContain('light our way');
    expect(pagesOf(SONG).pages).toHaveLength(3);
  });

  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
