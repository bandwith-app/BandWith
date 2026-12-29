import { fileURLToPath } from 'node:url';
import type { Page, TestInfo } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openEvent, SEED, intoLive } from '../support/flows';
import { cutText, largeText } from '../support/largeText';
import { becomeMember, secondDevice } from '../support/twoDevices';
import { editorPart, openRepertoire, openSongEditor } from '../support/songs';

/**
 * Lyrics in two taps (owner, 12-22): Find lyrics opens a web search with the
 * song in it, Paste lyrics brings back what was copied, cleaned and split,
 * with a preview. Made-up words only; nothing leaves the test for the web.
 */
const SHOTS = fileURLToPath(new URL('../.results/shots/', import.meta.url));
async function shot(app: App, info: TestInfo, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `${SHOTS}${name}-${info.project.name}.png` });
}

const COPIED = [
  '12 Contributors',
  'Harbor lanterns on the water',
  'Counting every passing train',
  '',
  'Hold the light, hold the light',
  'Till the morning comes again',
  'You might also like',
  '',
  'Silver ferries for my daughter',
  'Folding letters in the rain',
  '',
  'Hold the light, hold the light',
  'Till the morning comes again34Embed',
].join('\n');

/** The clipboard as this browser gives it (or refuses it), and the search page the app opens. */
async function stub(app: App, clipboard: string | null) {
  await app.page.evaluate((text) => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    window.open = ((url: string) => (w.__opened.push(String(url)), {})) as unknown as typeof window.open; // null would send the app itself to the link
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText: async () => { if (text === null) throw new Error('NotAllowedError'); return text; }, writeText: async () => {} },
      configurable: true,
    });
  }, clipboard);
}
const opened = (app: App) => app.page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
const editor = (app: App) => app.page.getByTestId('song-editor').filter({ visible: true });

/** Nothing cut or pushed off the side. */
async function fits(app: App) {
  expect(await app.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

/** The words part of the editor, for a song with none yet. */
async function openEditorEmpty(app: App) {
  await openRepertoire(app);
  await openSongEditor(app, 'Superstition', 'Words');
}

/** The editor as it opens: Details, with Find lyrics and Paste lyrics for the words (Repertoire 2.0). */
async function openEditor(app: App, title = 'Paper Boats') {
  await openRepertoire(app);
  await openSongEditor(app, title);
}
/**
 * Find and Paste for the words: in Details on a phone; a big screen has them over the words
 * once the song has some (Lyrics & chords is one tab away, and Details isn't said twice).
 */
async function findPaste(app: App) {
  const ed = editor(app);
  const inDetails = ed.getByRole('button', { name: app.t('Paste lyrics'), exact: true });
  if (await inDetails.count()) return { find: ed.getByRole('button', { name: app.t('Find lyrics'), exact: true }), paste: inDetails, search: /^Paper Boats .*lyrics$/ };
  await editorPart(app, 'words');
  return {
    find: ed.getByRole('button', { name: app.t('Find lyrics and chords'), exact: true }),
    paste: ed.getByRole('button', { name: app.t('Paste lyrics and chords'), exact: true }),
    search: /^Paper Boats .*lyrics chords$/,
  };
}
/** The words as they are read: the box keeps a section's # as signs nobody sees. */
const read = (value: string) => value.replace(/[\u2060-\u2064]/g, '');
const wordsBox = (app: App) => editor(app).getByRole('textbox', { name: app.t('Lyrics'), exact: true });

/**
 * Every line as Live lights it: seen in a frame at `to`, not yet three frames before, at `from`. On a quiet machine
 * that's 50 ms; a machine that froze for half a second says so, instead of passing it off as a line that's late.
 */
type Lit = { text: string; from: number; to: number };
const recordLit = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __lit: { text: string; from: number; to: number }[]; __go: number };
    w.__lit = [];
    w.__go = 0;
    const frames: number[] = [];
    let counted = false;
    const read = () => {
      const now = performance.timeOrigin + performance.now();
      frames.push(now);
      if (frames.length > 4) frames.shift();
      // The one: the last number has just gone.
      const counting = !!document.querySelector('[data-testid="countin-number"]');
      if (!w.__go && counted && !counting) w.__go = now;
      counted ||= counting;
      for (const l of document.querySelectorAll('[data-line][data-follow-now]')) {
        const text = (l.textContent ?? '').trim();
        if (text && w.__lit[w.__lit.length - 1]?.text !== text) w.__lit.push({ text, from: frames[0], to: now });
      }
      requestAnimationFrame(read);
    };
    read();
  });
const litLine = async (page: Page, words: string): Promise<Lit | null> =>
  (await page.evaluate(() => (window as unknown as { __lit: Lit[] }).__lit)).filter((l) => l.text.includes(words)).pop() ?? null;
/** How far `b` is from `ms` after `a`, past what the frames can't tell. */
const offBy = (a: Lit, b: Lit, ms = 0) => Math.max(0, b.from - a.to - ms, ms - (b.to - a.from));
const told = (...l: Lit[]) => l.map((x) => `${x.text}: ${Math.round(x.from - l[0].from)}–${Math.round(x.to - l[0].from)} ms`).join('; ');

test.describe('Find and paste lyrics', () => {
  test('@smoke the editor: search, paste, preview, use, undo', async ({ app }, info) => {
    await openEditor(app);
    await stub(app, COPIED);
    const ed = editor(app);
    const words = wordsBox(app);
    await editorPart(app, 'words');
    const before = await words.inputValue();
    await editorPart(app, 'details');

    const { find, paste, search } = await findPaste(app);
    await find.scrollIntoViewIfNeeded();
    await shot(app, info, 'lyrics-tools');
    await fits(app);
    await find.click();
    await expect.poll(() => opened(app)).toHaveLength(1);
    expect(new URL((await opened(app))[0]).searchParams.get('q')).toMatch(search);

    await paste.click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Paste lyrics') });
    await expect(sheet.getByText('Harbor lanterns on the water')).toBeVisible();
    await expect(sheet.locator('[data-left-out]')).toContainText('12 Contributors · You might also like · 34Embed');
    // The song has words already: the sheet says they are replaced, and nothing changed yet.
    await expect(sheet.getByText(app.t('These lyrics replace the ones the song has now.'))).toBeVisible();
    await shot(app, info, 'lyrics-preview');
    await fits(app);
    const use = sheet.getByRole('button', { name: app.t('Use these lyrics'), exact: true });
    await use.scrollIntoViewIfNeeded();
    await expect(use).toBeInViewport({ ratio: 0.99 });
    await use.click();
    await expect.poll(async () => read(await words.inputValue())).toMatch(/^Verse 1\nHarbor lanterns[\s\S]*\nChorus\nHold the light[\s\S]*\nVerse 2\nSilver[\s\S]*\nChorus\nHold the light[^\n]*\nTill the morning comes again$/);
    await shot(app, info, 'lyrics-in');

    // The editor's Undo, over the words, takes the pasted ones out again.
    await ed.getByRole('button', { name: app.t('Undo'), exact: true }).click();
    await expect(words).toHaveValue(before);
  });

  test('@smoke words typed by hand in a song that has none: the box and the keyboard stay', async ({ app }) => {
    await openEditorEmpty(app);
    const box = editor(app).getByRole('textbox', { name: app.t('Lyrics'), exact: true });
    await box.click();
    // Letter by letter, as a person: a fill would hide a box that goes away under the first one.
    await app.page.keyboard.type('Morning on the river line', { delay: 20 });
    await expect(box).toBeFocused();
    await expect(box).toHaveValue('Morning on the river line');
    await editor(app).locator('[data-chord-button]').filter({ visible: true }).click();
    await expect(editor(app).getByRole('button', { name: 'Morning', exact: true })).toBeVisible();
  });

  test('a clipboard the browser refuses: a box to paste into', async ({ app }, info) => {
    await openEditor(app);
    await stub(app, null);
    await (await findPaste(app)).paste.click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Paste lyrics') });
    await expect(sheet.getByRole('alert')).toContainText(app.t('Could not read the clipboard: paste into the box below.'));
    await sheet.getByRole('textbox', { name: app.t('Lyrics'), exact: true }).fill(COPIED);
    await shot(app, info, 'lyrics-box');
    await sheet.getByRole('button', { name: app.t('Preview'), exact: true }).click();
    await expect(sheet.getByText('Silver ferries for my daughter')).toBeVisible();
  });

  test('the phone closed the app while searching: the editor opens with the work', async ({ app }, info) => {
    await openEditor(app);
    await editor(app).getByLabel(app.t('Title'), { exact: true }).fill('Paper Boats (live)');
    await app.page.reload();
    await app.settle();
    await openRepertoire(app);
    await openSongEditor(app, 'Paper Boats');
    await expect(editor(app).getByLabel(app.t('Title'), { exact: true })).toHaveValue('Paper Boats (live)');
    await expect(app.page.locator('[data-kept-edit]').filter({ visible: true })).toBeVisible();
    await shot(app, info, 'lyrics-kept');
    await fits(app);
    await app.page.locator('[data-kept-edit]').filter({ visible: true }).getByRole('button', { name: app.t('Discard'), exact: true }).click();
    await expect(editor(app).getByLabel(app.t('Title'), { exact: true })).toHaveValue('Paper Boats');
  });

  test('@smoke 200% text: every button and note whole, in the editor and in the preview', async ({ app }, info) => {
    await openEditor(app);
    await stub(app, COPIED);
    const { paste } = await findPaste(app);
    await largeText(app);
    expect(await cutText(editor(app).locator('[data-find-paste]')), 'the buttons for the words').toEqual([]);
    await paste.click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Paste lyrics') });
    await expect(sheet.locator('[data-lyrics-preview]')).toBeVisible();
    await shot(app, info, 'lyrics-large');
    expect(await cutText(sheet), 'the preview').toEqual([]);
    await fits(app);
  });
});

/**
 * A .lrc file: words with a time on each line, so Live lights them with
 * nobody tapping (songs.line_timing, the same one Lyrics timing writes).
 */
const DB = 'bw-demo-db-v7';
// Uneven on purpose: Live's own estimate would light them elsewhere.
const LRC = [
  '[ti:Superstition]',
  '[ar:Somebody else]',
  '[length:00:20]',
  '[00:02.00]Harbor lanterns on the water',
  '[00:03.00]Counting every passing train',
  '',
  '[00:09.00]Hold the light, hold the light',
  '[00:12.00]Till the morning comes again',
  '[00:16.00]',
].join('\r\n');

async function timedSong(app: App, over: Record<string, unknown> = {}) {
  await app.page.evaluate(
    ({ k, over }) => {
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      const s = db.songs.find((x: { title: string }) => x.title === 'Superstition');
      Object.assign(s, {
        bpm: 120, time_signature: '4/4', count_in_bars: 1, pickup_beats: 0, chord_chart: null, line_timing: null, backing_track: false,
        audio_url: null, chart_url: null, tempo_map: null, first_downbeat_ms: null, duration_seconds: 20,
        lyrics: '# Verse\n[Am]Harbor lanterns on the [G]water\nCounting every passing train\n\n# Chorus\n[F]Hold the light, hold the light\nTill the morning comes [C]again',
        ...over,
      });
      localStorage.setItem(k, JSON.stringify(db));
      localStorage.setItem('bw-live-v2', 'on');
    },
    { k: DB, over },
  );
  await app.open();
}

/** The sheet of Import: what it found in the file, each part taken or left. */
const importSheet = (app: App) => app.page.getByRole('dialog').filter({ has: app.page.getByTestId('import-sheet') }).last();

/** Picks the .lrc from Import, in Lyrics & chords; the preview shows its times. */
async function pickLrc(app: App, body = LRC, name = 'superstition.lrc') {
  await editor(app).getByRole('button', { name: app.t('Import', { context: 'verb' }), exact: true }).click();
  const sheet = importSheet(app);
  const chosen = app.page.waitForEvent('filechooser');
  await sheet.getByRole('button', { name: app.t('Choose a file'), exact: true }).click();
  await (await chosen).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(body) });
  await expect(sheet.locator('[data-line-times]')).toContainText(app.t('{n} lines with their times: they light up by themselves.', { n: body.match(/^\[\d\d:\d\d\.\d\d\]./gm)!.length }));
  return sheet;
}
const savedSong = async (app: App) => (await app.readDb()).songs.find((s) => s.title === 'Superstition')! as Record<string, unknown>;

test.describe('A .lrc file', () => {
  test('@smoke only the times go on the song; in Live each line lights at its time, with nobody tapping', async ({ app }, info) => {
    test.slow();
    await timedSong(app);
    const before = (await savedSong(app)).lyrics;
    await openRepertoire(app);
    await openSongEditor(app, 'Superstition', 'Words');
    const sheet = await pickLrc(app);
    await expect(sheet.getByText(app.t('The song has these words already: add only the times, and your words and chords stay as they are.'))).toBeVisible();
    await shot(app, info, 'lrc-preview');
    await fits(app);
    await sheet.getByRole('button', { name: app.t('Add to the song'), exact: true }).click();
    await expect(app.page.getByText(app.t('Added. Save to keep it'))).toBeVisible();
    await shot(app, info, 'lrc-in');
    await editor(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect.poll(async () => (await savedSong(app)).line_timing as object | null).toMatchObject({ at: [4, 6, 18, 24], from: 'lrc' });
    expect((await savedSong(app)).lyrics, 'the words and chords are the band’s').toBe(before);
    expect((await savedSong(app)).artist, 'an artist already written stays').not.toBe('Somebody else');

    await app.open();
    await openEvent(app, SEED.gigToday);
    await intoLive(app);
    await app.settle();
    await recordLit(app.page);
    await app.page.getByRole('button', { name: app.t('Play: count in the band, then the song starts'), exact: true }).filter({ visible: true }).last().click();
    await expect.poll(() => litLine(app.page, 'hold the light'), { timeout: 30_000 }).not.toBeNull();
    await app.page.screenshot({ path: `${SHOTS}lrc-live-${info.project.name}.png` });
    await expect.poll(() => litLine(app.page, 'Till the morning'), { timeout: 10_000 }).not.toBeNull();
    const [hold, till] = [(await litLine(app.page, 'hold the light'))!, (await litLine(app.page, 'Till the morning'))!];
    const go = await app.page.evaluate(() => (window as unknown as { __go: number }).__go);
    expect(go).toBeGreaterThan(0);
    // Live lights a line LINE_LEAD_MS before it starts (playhead.ts).
    for (const [line, at] of [[hold, 9000], [till, 12000]] as const) expect(offBy({ text: 'the song starts', from: go, to: go }, line, at - 300), told({ text: 'the song starts', from: go, to: go }, line)).toBeLessThan(700);
    // And as far from each other as in the file.
    expect(offBy(hold, till, 3000), told(hold, till)).toBeLessThan(300);
  });

  test('the tempo changes, the leader jumps: a member’s phone lights the same line at the same moment, as far apart as in the file', async ({ app }, info) => {
    test.slow();
    test.skip(!['phone-portrait', 'android'].includes(info.project.name), 'the times are the same on every screen: the two phones are enough');
    // Ferry Lights' track: bar 1 at 1 s, 120 BPM, then 92 from 17 s.
    const ferry = (await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')! as Record<string, unknown>;
    const words = ['Harbor lanterns on the water', 'Counting every passing train', 'Hold the light, hold the light', 'Till the morning comes again', 'Silver ferries for my daughter', 'Folding letters in the rain', 'Porch light burning by the river', 'Two more stops until the end'];
    const at = [3, 6.2, 9.1, 15.5, 19.3, 23.1, 27.3, 30];
    const lrc = at.map((s, i) => `[00:${s.toFixed(2).padStart(5, '0')}]${words[i]}`).join('\n');
    await timedSong(app, { lyrics: '', duration_seconds: 32, audio_url: ferry.audio_url, tempo_map: ferry.tempo_map, first_downbeat_ms: ferry.first_downbeat_ms });
    await openEditorEmpty(app);
    const sheet = await pickLrc(app, lrc, 'song.lrc');
    await sheet.getByRole('button', { name: app.t('Add to the song'), exact: true }).click();
    await editor(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect.poll(async () => (await savedSong(app)).line_timing as object | null).toMatchObject({ from: 'lrc', ms: at.map((s) => s * 1000) });

    const openLive = async (one: App) => {
      await openEvent(one, SEED.gigToday);
      await intoLive(one);
      await one.settle();
    };
    await app.open();
    await openLive(app);
    await becomeMember(app);
    const { page, other } = await secondDevice(app);
    await page.goto('/');
    await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await other.settle();
    await openLive(other);
    await recordLit(app.page);
    await recordLit(page);
    await app.page.getByRole('button', { name: app.t('Play: count in the band, then the song starts'), exact: true }).filter({ visible: true }).last().click();

    /** Both phones light it, together; when. */
    const both = async (i: number) => {
      await expect.poll(() => litLine(page, words[i]), { timeout: 30_000 }).not.toBeNull();
      await expect.poll(() => litLine(app.page, words[i]), { timeout: 5_000 }).not.toBeNull();
      const [mine, theirs] = [(await litLine(app.page, words[i]))!, (await litLine(page, words[i]))!];
      expect(offBy(mine, theirs), `on both phones, ${told(mine, theirs)}`).toBeLessThan(300);
      return theirs;
    };
    const second = await both(1);
    const third = await both(2);
    expect(offBy(second, third, 2900), told(second, third)).toBeLessThan(300);
    // The leader jumps past the tempo change: a long press on the line, then Sync the band here.
    const box = (await app.page.locator('[data-line]').filter({ hasText: words[4], visible: true }).first().boundingBox())!;
    await app.page.mouse.move(box.x + 40, box.y + box.height / 2);
    await app.page.mouse.down();
    const here = app.page.getByRole('button', { name: app.t('Sync the band here'), exact: true }).filter({ visible: true });
    await expect(here).toBeVisible();
    await app.page.mouse.up();
    // A held line opens "Note on this line" too, over the question: closed first.
    const note = app.page.getByRole('dialog', { name: app.t('Note on this line') });
    if (await note.isVisible()) await note.getByRole('button', { name: app.t('Close'), exact: true }).first().click();
    await here.click();
    const sixth = await both(5);
    const seventh = await both(6);
    expect(offBy(sixth, seventh, 4200), `at the new tempo, ${told(sixth, seventh)}`).toBeLessThan(300);
    await app.page.screenshot({ path: `${SHOTS}lrc-live-jump-${info.project.name}.png` });
    await page.screenshot({ path: `${SHOTS}lrc-live-member-${info.project.name}.png` });
    await both(7);
    // The line jumped over never lit, on either phone.
    expect(await litLine(app.page, words[3])).toBeNull();
    expect(await litLine(page, words[3])).toBeNull();
  });

  test('no BPM: the preview asks for it; 200% text is whole', async ({ app }, info) => {
    await timedSong(app, { bpm: null, lyrics: '' });
    await openEditorEmpty(app);
    const sheet = await pickLrc(app);
    const use = sheet.getByRole('button', { name: app.t('Add to the song'), exact: true });
    await expect(use).toHaveAttribute('aria-disabled', 'true');
    await sheet.getByLabel('BPM', { exact: true }).fill('120');
    await expect(use).not.toHaveAttribute('aria-disabled');
    await largeText(app);
    await shot(app, info, 'lrc-large');
    expect(await cutText(sheet)).toEqual([]);
    await use.click();
    await editor(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect.poll(async () => (await savedSong(app)).line_timing as object | null).toMatchObject({ at: [4, 6, 18, 24] });
    expect((await savedSong(app)).bpm).toBe(120);
  });

  test('a new song from a .lrc: title, words and times in one go', async ({ app }, info) => {
    await openRepertoire(app);
    await app.button('Add song').first().click();
    await app.settle();
    // Add song is the editor's own page, empty: the file comes in from Import.
    const add = app.page.getByTestId('song-add-page');
    await add.locator('[data-editor-tabs] [data-tab="words"]').click();
    const sheet = await pickLrc(app, LRC.replace('Superstition', 'Ferry by night'), 'ferry.lrc');
    await sheet.getByLabel('BPM', { exact: true }).fill('120');
    await shot(app, info, 'lrc-add');
    await fits(app);
    await sheet.getByRole('button', { name: app.t('Add to the song'), exact: true }).click();
    await expect(add.getByRole('heading', { level: 1 })).toHaveText('Ferry by night');
    await add.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === 'Ferry by night')?.line_timing as object | null).toMatchObject({ at: [4, 6, 18, 24], from: 'lrc' });
  });
});
