import { test, expect } from '@playwright/test';
import { escapeRe } from '../support/flows';
import { openSong, openSongMenus, openSongOptions, playOnPage, songPage } from '../support/songs';
import { asPerson, asToni, BAND, BAND_ID, diary, notices, onServer, person, sql, type Person } from './people';
import { closeInbox, openInbox, openNotice } from './sees';
import { addPages, addSounds, AUDIO, bandsSheet, CLICK, inEditor, openAdd, openPencil, openView, pad, PAGES, part, penDown, putChord, putSign, shiftKey, songState, starts, tapBar, tapWord, tool, toRepertoire, writeWords, writing } from './songDay';

/**
 * The songs of a band for a week. Leo (the admin) writes one, Marta (a member) makes it hers and sends
 * something back, and Gian only reads: what each of them has in front of them, with the app closed at the worst moment.
 */
const SONG = 'River Lamps';
const OLD = 'Paper Boats';
const WORDS = '# Verse 1\n[C]The river keeps the lamps\n[F]I walk it home with you\n# Chorus\n[G]Light the water, light the way';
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

test('a song, from the admin who writes it to the member who makes it hers', async () => {
  test.setTimeout(2_000_000);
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
    await addPages(leo, PAGES);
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
      if (!pagesOf(SONG)) await addPages(leo, PAGES);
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
    for (const [p, id] of [[marta, MARTA], [gian, 'a0000000-0000-4000-8000-000000000002']] as const) {
      const all = told(id, SONG);
      note(`  - ${p.who}: ${all.map((n) => `${n.type} "${n.title}" "${n.body}"`).join(' // ') || 'nothing'}`);
      const lines = all.map((n) => `${n.type} ${n.title} ${n.body}`);
      expect(new Set(lines).size, lines.join('\n')).toBe(lines.length);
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
    await (await openSongOptions(marta)).getByRole('button', { name: starts(marta.t('Add to My songs')) }).click();
    await expect(marta.page.getByText(marta.t('Added to My songs'), { exact: true })).toBeVisible();
    await (await openSongOptions(marta)).getByRole('button', { name: starts(marta.t('Open in My songs')) }).click();
    await expect(songState(marta)).toContainText(marta.t('Same as {band}', { band: BAND }));
    await expect(songPage(marta).locator('[data-my-marks]').first()).toBeAttached();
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
  });
  await step('V3 she proposes it, and the app is closed on the button', async () => {
    await songState(marta).click();
    await marta.settle();
    await marta.shot('what-she-changed');
    await bandsSheet(marta).getByRole('textbox').first().fill('Softer into the chorus?');
    await bandsSheet(marta).getByRole('button', { name: marta.t('Propose to {band}', { band: BAND }), exact: true }).click();
    await marta.reopen();
    await marta.page.waitForTimeout(3_000);
    await openIt(marta, SONG, 'mine');
    const waits = songState(marta).filter({ hasText: marta.t('Waiting for {band}', { band: BAND }) });
    if (!(await waits.isVisible().catch(() => false)) && !sql(`select 1 from song_suggestions where kind = 'version'`).length) {
      note('  - closed before it went: she proposes it again');
      await songState(marta).click();
      await marta.settle();
      await bandsSheet(marta).getByRole('button', { name: marta.t('Propose to {band}', { band: BAND }), exact: true }).click();
    }
    await expect(waits).toBeVisible({ timeout: 20_000 });
    await onServer('one proposal', () => sql(`select status from song_suggestions where kind = 'version'`), [{ status: 'pending' }]);
  });
  await step('V4 Leo is told once, compares and takes it; Gian is not asked', async () => {
    await onServer('told once', () => told(LEO, SONG).map((n) => n.type), ['song_suggestion']);
    expect(sql(`select 1 from notifications where type = 'song_suggestion' and user_id <> '${LEO}'`)).toHaveLength(0);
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
    for (const [who, id] of [['marta', MARTA], ['gian', 'a0000000-0000-4000-8000-000000000002']] as const) note(`  - ${who}: ${told(id, SONG).map((n) => `${n.type} "${n.title}" "${n.body}"`).join(' // ')}`);
    // She is told that it was accepted; that the song she wrote changed is not news to her.
    expect(told(MARTA, SONG).filter((n) => n.type === 'song_suggestion_reviewed')).toHaveLength(1);
  });
  await step('V6 a sign on a word of hers stays hers, when the band changes the song after', async () => {
    await marta.reopen();
    await openIt(marta, OLD);
    await (await openSongOptions(marta)).getByRole('button', { name: starts(marta.t('Add to My songs')) }).click();
    await expect(marta.page.getByText(marta.t('Added to My songs'), { exact: true })).toBeVisible();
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

  notices();
  expect(failed, 'steps that failed').toEqual([]);
});
