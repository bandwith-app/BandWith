import { fileURLToPath } from 'node:url';
import type { Locator, TestInfo } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { largeText } from '../support/largeText';
import { editOpenSong, editorPart, openMoreTools, openRepertoire, openSong, openSongEditor, openSongMenus, openSongOptions, openTempo, pagePlay, saveSongSection, songEditor, songPage } from '../support/songs';

/**
 * Block 3 (Dec 20 feedback): the song page is for playing, admins get one
 * editor with one Save, in the page (cases 33, 34, 35, 36, 37, 41, 42, 45, 50, 251).
 * The same promises on the pages of Repertoire 2.0: the menus come with a tap,
 * Edit song is in them, and the editor has Details, Lyrics & chords and Chart
 * where Easy and Expert were.
 * Each case saves the "after" screen of every device project to
 * e2e/.results/shots/<case>[-<state>]-<project>.png.
 */

const SHOTS = fileURLToPath(new URL('../.results/shots/', import.meta.url));
async function shot(app: App, info: TestInfo, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `${SHOTS}${name}-${info.project.name}.png` });
}

/** The page's menus: every button whole on the screen (a click alone would scroll to one pushed off the side). */
async function menusFit(app: App, buttons: Locator[]) {
  for (const button of buttons) {
    await expect(button).toBeInViewport({ ratio: 0.99 });
    // Its words inside it, not spilling over the next button. (The words themselves: a small button's 44 px tap reaches around it on purpose.)
    const spill = await button.evaluate((b) => {
      const words = document.createRange();
      words.selectNodeContents(b);
      const box = b.getBoundingClientRect();
      const inside = [...words.getClientRects()].filter((r) => r.width > 0);
      return Math.max(0, ...inside.map((r) => Math.max(box.left - r.left, r.right - box.right)));
    });
    expect(spill).toBeLessThanOrEqual(1);
  }
}

const saveButton = (app: App) => songEditor(app).getByRole('button', { name: app.t('Save'), exact: true });
const field = (app: App, name: string) => songEditor(app).getByRole('textbox', { name: app.t(name), exact: true });
const closeEditor = (app: App) =>
  // On the Duo the button sits in the rail, outside the editor: look on the whole page.
  app.page.getByRole('button', { name: app.t('Close the editor'), exact: true }).filter({ visible: true }).first().click();
const song = async (app: App, title: string) => (await app.readDb()).songs.find((s) => s.title === title) as Record<string, unknown>;

test.describe('Block 3 · song page and editor', () => {
  test('@smoke 33 the song page is for playing: views, words, Play; only admins get Edit song', async ({ app }, info) => {
    await openRepertoire(app);
    await openSong(app, 'Paper Boats');
    const page = songPage(app);
    // No five tabs and no pencils.
    for (const old of ['Audio & files', 'Get ready for Live', 'Band notes', 'Just for you']) {
      await expect(page.getByRole('tab', { name: app.t(old), exact: true })).toHaveCount(0);
    }
    for (const pencil of ['Edit song info', 'Place chords', 'Edit lyrics & chords', 'Edit audio & files', 'Edit band notes']) {
      await expect(page.getByRole('button', { name: app.t(pencil), exact: true })).toHaveCount(0);
    }
    // The band's note stays in reach for players: on the page, before the words.
    await expect(page).toContainText('Capo 2 on acoustic.');
    await openSongMenus(app);
    // The views the song has. Chords is a switch over the words, not a view of its own.
    const views = page.getByRole('tablist', { name: app.t('Song view') });
    const chords = page.locator('[data-menu="bottom"] [data-chords]');
    await expect(views.getByRole('tab', { name: app.t('Lyrics'), exact: true })).toBeVisible();
    await expect(chords).toBeVisible();
    await expect(views.getByRole('tab', { name: app.t('Score', { context: 'song' }), exact: true })).toHaveCount(0);
    // Playing is on the page itself: Practice, the reader over it, is gone from here.
    const play = pagePlay(app);
    const pen = page.getByRole('button', { name: app.t('Edit song'), exact: true });
    const options = page.getByRole('button', { name: app.t('Options'), exact: true });
    await menusFit(app, [play, chords, pen, options]);
    await shot(app, info, '33-admin');

    await app.setRole('member');
    await openRepertoire(app);
    await openSong(app, 'Paper Boats');
    await openSongMenus(app);
    await expect(pen).toHaveCount(0);
    await menusFit(app, [play, chords, options]);
    await shot(app, info, '33-member');
    // Members: Suggest a change is the first thing in Options.
    const sheet = await openSongOptions(app);
    await expect(sheet.getByRole('button', { name: new RegExp(`^${app.t('Suggest a change')}`) })).toBeInViewport({ ratio: 0.99 });
    await expect(sheet.getByRole('button', { name: new RegExp(`^${app.t('Edit song')}`) })).toHaveCount(0);
  });

  test('@smoke 34 the editor opens in the song page; X keeps the changes, Discard drops them, Save goes back to the song', async ({ app }, info) => {
    await openRepertoire(app);
    await openSongEditor(app, 'Paper Boats');
    // In the page, not a sheet stacked over it.
    await expect(songEditor(app)).toBeVisible();
    await field(app, 'Title').fill('Paper Boats (live)');
    await shot(app, info, '34');
    // "Save your changes?" is gone: nothing is lost by closing, so nothing is asked. The changes wait on
    // the device, that is said, and they are there at the next opening.
    await closeEditor(app);
    await expect(app.page.getByText(app.t('Draft kept. Not saved for the band yet.'))).toBeVisible();
    await expect(songEditor(app)).toHaveCount(0);
    await expect(songPage(app).getByRole('heading', { level: 1 })).toHaveText('Paper Boats');
    await editOpenSong(app);
    await expect(field(app, 'Title')).toHaveValue('Paper Boats (live)');
    await songEditor(app).locator('[data-kept-edit]').getByRole('button', { name: app.t('Discard'), exact: true }).click();
    await expect(field(app, 'Title')).toHaveValue('Paper Boats');
    await expect(saveButton(app)).toHaveAttribute('aria-disabled', 'true');

    // Save also brings me back to the song, saved.
    await field(app, 'Artist').fill('June C.');
    await saveSongSection(app);
    await expect(songEditor(app)).toHaveCount(0);
    // The artist is read in Options, under the song's name.
    await expect(await openSongOptions(app)).toContainText(/June C\./i);
    expect((await song(app, 'Paper Boats')).artist).toBe('June C.');
  });

  test('@smoke 35 Details: title, artist, lyrics and chords, recording, one Save; each thing in one place', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openSongEditor(app, 'Ferry Lights');
    await expect(field(app, 'Title')).toHaveValue('Ferry Lights');
    await expect(field(app, 'Artist')).toBeVisible();
    await expect(ed.getByTestId('slot-recording')).toBeVisible();
    await expect(saveButton(app)).toHaveCount(1);
    await expect(ed.getByRole('group', { name: app.t('Editor mode') })).toHaveCount(0);
    await shot(app, info, '35');
    // The BPM is here, with the key, and nowhere else.
    await expect(field(app, 'BPM')).toHaveCount(1);
    await editorPart(app, 'words');
    await expect(field(app, 'Lyrics')).toBeVisible();
    await expect(ed.getByText(app.t('Chord puts one on a word.')).or(ed.getByText(app.t('Tap a chord to change it.'))).first()).toBeVisible();
    await expect(field(app, 'BPM')).toHaveCount(0);
    await editorPart(app, 'chart');
    await expect(field(app, 'BPM')).toHaveCount(0);
  });

  test('@smoke 50 no recording yet: four ways to add one, YouTube in its own field', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openSongEditor(app, 'Paper Boats');
    // On a phone the recording's link is with the rarer tools.
    await openMoreTools(app);
    const ways = ed.getByRole('group', { name: app.t('Add'), exact: true });
    for (const way of [app.t('Recording'), app.t('Recording link'), 'YouTube', 'Spotify']) await expect(ways.getByRole('button', { name: way, exact: true })).toBeVisible();
    await ways.getByRole('button', { name: 'YouTube', exact: true }).click();
    const video = field(app, 'YouTube video');
    // Opened by a tap: it has the focus and shows whole, inside the page.
    await expect(video).toBeFocused();
    await app.settle();
    await expect(video).toBeInViewport({ ratio: 0.99 });
    await video.fill('https://youtu.be/abcdefghijk');
    await shot(app, info, '50-editor');
    await saveButton(app).click();
    await expect.poll(() => song(app, 'Paper Boats')).toMatchObject({ youtube_url: 'https://youtu.be/abcdefghijk' });
  });

  test('@smoke 36 one draft: what is changed in a part is there from the others; the chart by sections and bars', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openSongEditor(app, 'Harbor Lights');
    await field(app, 'Title').fill('Harbor Lights (slow)');
    await field(app, 'BPM').fill('72');
    await editorPart(app, 'words');
    await expect(field(app, 'Lyrics')).toHaveValue(/Harbor lights are burning low/);
    // Structure is the Chart now: every section with its name and its bars.
    await editorPart(app, 'chart');
    await expect(ed.locator('[data-chart-section]').first()).toBeVisible();
    await expect(ed.locator('[data-chart-section]').first().locator('[data-cell]')).toHaveCount(4);
    await shot(app, info, '36');
    await editorPart(app, 'details');
    await expect(field(app, 'Title')).toHaveValue('Harbor Lights (slow)');
    await expect(field(app, 'BPM')).toHaveValue('72');
    await saveSongSection(app);
    await expect.poll(() => song(app, 'Harbor Lights (slow)')).toMatchObject({ bpm: 72 });
  });

  test('@smoke 37 placing chords: Save stays visible, and the word is never under the tools', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openSongEditor(app, 'Paper Boats', 'Chords');
    const before = (await song(app, 'Paper Boats')).lyrics;
    const chords = ed.locator('[data-chord]');
    const was = await chords.first().textContent();
    await chords.first().click();
    // The chord picked is seen, over the tools, on every screen.
    const picked = ed.locator('[data-chord][aria-pressed="true"]').or(ed.locator('[data-place][aria-pressed="true"]')).first();
    await expect(picked).toBeInViewport();
    await expect
      .poll(() =>
        picked.evaluate((w) => {
          const r = w.getBoundingClientRect();
          return [r.top + 4, r.bottom - 4].every((y) => !document.elementFromPoint(r.left + r.width / 2, y)?.closest('[data-editor-foot]'));
        }),
      )
      .toBe(true);
    const others = ed.getByRole('group', { name: app.t('Chords of the song') }).getByRole('button', { pressed: false });
    await others.first().click();
    await expect(chords.first()).not.toHaveText(was!);
    // Still picking: Save is there.
    await expect(saveButton(app)).toBeInViewport({ ratio: 0.99 });
    await expect(saveButton(app)).not.toHaveAttribute('aria-disabled', 'true');
    await shot(app, info, '37');
    await saveButton(app).click();
    // "Chords saved" says "Saved for the band" now, as every other save here.
    await expect(app.page.getByText(app.t('Saved for the band')).first()).toBeVisible();
    await expect(songEditor(app)).toHaveCount(0);
    expect((await song(app, 'Paper Boats')).lyrics).not.toBe(before);
  });

  test('37 a phone held sideways, normal and largest text: Done in reach, what is picked clear of the tools; the largest has one row of head', async ({ app }, info) => {
    test.skip(info.project.name !== 'phone-portrait', 'one phone, turned');
    await app.page.setViewportSize({ width: 844, height: 390 });
    await openRepertoire(app);
    const ed = await openSongEditor(app, 'Harbor Lights', 'Chords');
    const foot = ed.locator('[data-editor-foot="picker"]');
    const done = foot.getByRole('button', { name: app.t('Done'), exact: true });
    const fits = async (picked: Locator) => {
      await expect(done).toBeInViewport({ ratio: 0.99 });
      await expect(saveButton(app)).toBeInViewport({ ratio: 0.99 });
      await expect
        .poll(() =>
          picked.evaluate((w) => {
            const r = w.getBoundingClientRect();
            return [r.top + 4, r.bottom - 4].every((y) => y > 0 && !document.elementFromPoint(r.left + r.width / 2, y)?.closest('[data-editor-foot], [data-editor-top]'));
          }),
        )
        .toBe(true);
    };
    // The normal text: the tall tools of a bar.
    await editorPart(app, 'chart');
    await ed.locator('[role="button"][data-cell="0:1"]').click();
    const modes = foot.getByRole('group', { name: app.t('What to change') }).getByRole('button');
    for (const mode of [app.t('Signs', { context: 'band' }), app.t('Phrase')]) {
      await modes.filter({ hasText: mode }).click();
      await fits(ed.locator('[role="button"][data-cell="0:1"]'));
      // To the end of them and back: Done hasn't moved.
      const y = (await done.boundingBox())!.y;
      await foot.evaluate((el) => (el.scrollTop = el.scrollHeight));
      expect(Math.abs((await done.boundingBox())!.y - y)).toBeLessThanOrEqual(1);
      await shot(app, info, `37-sideways-${mode === app.t('Phrase') ? 'phrase' : 'signs'}`);
    }
    await done.click();
    await editorPart(app, 'words');
    await largeText(app);
    await ed.locator('[data-chord]').nth(3).click();
    await fits(ed.locator('[data-chord][aria-pressed="true"]').or(ed.locator('[data-place][aria-pressed="true"]')).first());
    await expect(foot.getByRole('textbox')).toBeInViewport({ ratio: 0.99 });
    await expect(ed.locator('[data-find-paste]')).toBeHidden();
    expect((await ed.locator('[data-editor-head]').boundingBox())!.height).toBeLessThanOrEqual(72);
    await shot(app, info, '37-large-text-sideways');
    await done.click();
    await editorPart(app, 'chart');
    await ed.locator('[role="button"][data-cell="0:1"]').click();
    for (let i = 0; i < (await modes.count()); i++) {
      await modes.nth(i).click();
      await fits(ed.locator('[role="button"][data-cell="0:1"]'));
    }
  });

  test('@smoke 41 tempo, time signature and count-in are saved together; another part keeps them', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openSongEditor(app, 'Ferry Lights', 'Timing');
    await field(app, 'BPM').fill('133');
    await ed.getByRole('button', { name: app.t('Time signature {time}', { time: '6/8' }), exact: true }).click();
    const two = ed.getByRole('button', { name: app.t('2 bars'), exact: true });
    // Ferry Lights has a track, and with one nothing counts in: the count is set for the band alone.
    if (!(await two.count())) await ed.getByRole('tablist', { name: app.t('How you play it') }).getByRole('tab', { name: app.t('Band only'), exact: true }).click();
    await two.click();
    await editorPart(app, 'words');
    await editorPart(app, 'details');
    await openTempo(app);
    await expect(field(app, 'BPM')).toHaveValue('133');
    await expect(two).toHaveAttribute('aria-pressed', 'true');
    await shot(app, info, '41');
    await saveButton(app).click();
    await expect.poll(() => song(app, 'Ferry Lights')).toMatchObject({ bpm: 133, time_signature: '6/8', count_in_bars: 2 });
  });

  test('@smoke 42 a save that fails says so right by Save, and the editor stays open', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openSongEditor(app, 'Paper Boats');
    await openMoreTools(app);
    await ed.getByRole('group', { name: app.t('Status') }).getByRole('button', { name: app.t('Learning'), exact: true }).click();
    await app.page.evaluate(() => ((window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { songs: 'fail' }));
    await saveButton(app).click();
    const err = ed.getByRole('alert').filter({ hasText: app.t('Not saved. Nothing is lost.') });
    await expect(err).toBeVisible();
    await expect(err).toBeInViewport();
    // Save is at the top now: the error is right under it, over the page, wherever that was scrolled.
    const e = (await err.boundingBox())!;
    const s = (await saveButton(app).boundingBox())!;
    expect(e.y).toBeGreaterThanOrEqual(s.y + s.height - 1);
    expect(e.y - (s.y + s.height), 'close to Save').toBeLessThan(120);
    await expect(songEditor(app)).toBeVisible();
    // Said once: not over the list too (wide screens show both).
    await expect(app.page.getByText(app.t('Could not update the song'))).toHaveCount(0);
    await shot(app, info, '42');
    // Try again once the server answers: saved, back on the song.
    await app.page.evaluate(() => ((window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {}));
    await err.getByRole('button', { name: app.t('Try again'), exact: true }).click();
    await expect(songEditor(app)).toHaveCount(0);
    await expect.poll(async () => (await song(app, 'Paper Boats')).status).toBe('learning');
  });

  test('@smoke 45 the song’s files: name, type and where each is used', async ({ app }, info) => {
    await app.editDb((db) => {
      const s = db.songs.find((x) => x.title === 'Ferry Lights')!;
      s.chart_url = 'sb://song-files/demo-fixtures/tempo/ferry-lights-score.pdf';
    });
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    // They were at the end of the page: now behind Options > Files, which says what there is.
    const options = await openSongOptions(app);
    const row = options.getByRole('button', { name: new RegExp(`^${app.t('Files')}`) });
    await expect(row).toContainText(`${app.t('Recording')} · ${app.t('Score')}`);
    await row.click();
    await app.settle();
    const sheet = app.page.getByRole('dialog').filter({ visible: true }).last();
    const files = sheet.getByRole('list', { name: app.t('Files') });
    await expect(files).toContainText('hudson-line-track.m4a');
    await expect(files).toContainText(`${app.t('Recording')} · ${app.t('Practice, rehearsals, gigs')}`);
    await expect(files).toContainText('ferry-lights-score.pdf');
    await expect(files).toContainText(`${app.t('Score')} · ${app.t('Practice, rehearsals, gigs')}`);
    await expect(files).not.toContainText(app.t('Uploaded'));
    await expect(sheet.getByRole('button', { name: app.t('Add a file'), exact: true })).toBeVisible();
    await expect(files.getByRole('button', { name: /\|/ })).toHaveCount(0);
    await expect(files).not.toContainText('|');
    await shot(app, info, '45');
  });

  test('@smoke 251 two admins on the same song: their note is not wiped', async ({ app }, info) => {
    await openRepertoire(app);
    await openSongEditor(app, 'Paper Boats');
    await field(app, 'Band note').fill('Slow intro');
    // Marta saves her note meanwhile, on her phone.
    await app.page.evaluate(() => {
      const db = (globalThis as unknown as { __bwDemoDb: () => { songs: Record<string, unknown>[] } }).__bwDemoDb();
      const s = db.songs.find((x) => x.title === 'Paper Boats')!;
      Object.assign(s, { notes: 'Start on the bass', updated_at: new Date(Date.now() + 1000).toISOString(), updated_by: '10000002-0000-4000-8000-000000000002' });
    });
    await saveButton(app).click();
    const ask = app.page.getByRole('dialog', { name: app.t('{name} changed these notes', { name: 'Marta C.' }) });
    await expect(ask).toBeVisible();
    await expect(ask).toContainText('Slow intro');
    await expect(ask).toContainText('Start on the bass');
    await shot(app, info, '251');
    // The three ways out are whole on the screen, no scrolling (Duo laptop).
    for (const b of await ask.getByRole('button', { name: new RegExp(`^${app.t('Keep both')}$|^${app.t('Use mine', { context: 'version' })}$|^${app.t('Use {name}’s', { name: '.*' })}$`) }).all()) await expect(b).toBeInViewport({ ratio: 0.99 });
    await ask.getByRole('button', { name: app.t('Keep both'), exact: true }).click();
    await expect.poll(async () => (await song(app, 'Paper Boats')).notes).toBe('Start on the bass\nSlow intro');
  });
});
