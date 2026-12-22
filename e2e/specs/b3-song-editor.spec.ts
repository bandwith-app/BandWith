import { fileURLToPath } from 'node:url';
import type { Locator, TestInfo } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * Block 3 (Dec 20 feedback): the song page is for playing, admins get one
 * editor with one Save, in the page (cases 33, 34, 35, 36, 37, 41, 42, 45, 251).
 * Each case saves the "after" screen of every device project to
 * e2e/.results/shots/<case>[-<state>]-<project>.png.
 */

const SHOTS = fileURLToPath(new URL('../.results/shots/', import.meta.url));
async function shot(app: App, info: TestInfo, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `${SHOTS}${name}-${info.project.name}.png` });
}

/** The song page's bar: every button whole on the screen (a click alone would scroll to one pushed off the side). */
async function barFits(app: App, names: string[]) {
  for (const name of names) {
    const button = songPage(app).getByRole('button', { name: new RegExp(`^${app.t(name)}`) }).filter({ visible: true }).last();
    await expect(button, name).toBeInViewport({ ratio: 0.99 });
    // Its label inside it, not spilling over the next button.
    expect(await button.evaluate((b) => b.scrollWidth - b.clientWidth), name).toBeLessThanOrEqual(1);
  }
}

const editor = (app: App) => app.page.getByTestId('song-editor').filter({ visible: true });

/** The song's page, then its Editor (admins): the editor opens in the page. */
async function openEditor(app: App, title: string): Promise<Locator> {
  await openSong(app, title);
  await songPage(app).getByRole('button', { name: app.t('Editor'), exact: true }).click();
  await app.settle();
  await expect(editor(app)).toBeVisible();
  return editor(app);
}

const mode = (ed: Locator, app: App, which: 'Easy' | 'Expert') => ed.getByRole('group', { name: app.t('Editor mode') }).getByRole('button', { name: app.t(which), exact: true });
const tab = (ed: Locator, app: App, name: string) => ed.getByRole('tablist', { name: app.t('Editor sections') }).getByRole('tab', { name: app.t(name), exact: true });
const saveButton = (ed: Locator, app: App) => ed.getByRole('button', { name: app.t('Save'), exact: true });
const song = async (app: App, title: string) => (await app.readDb()).songs.find((s) => s.title === title) as Record<string, unknown>;

test.describe('Block 3 · song page and editor', () => {
  test('@smoke 33 the song page is for playing: views, words, Practice; only admins get the Editor', async ({ app }, info) => {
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
    // The views the song has, as chips.
    const views = page.getByRole('tablist', { name: app.t('Song view') });
    await expect(views.getByRole('tab', { name: app.t('Lyrics'), exact: true })).toBeVisible();
    await expect(views.getByRole('tab', { name: app.t('Chords'), exact: true })).toBeVisible();
    await expect(views.getByRole('tab', { name: app.t('Score'), exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) })).toBeVisible();
    await expect(page.getByRole('button', { name: app.t('Editor'), exact: true })).toBeVisible();
    // The band's note stays in reach for players.
    await expect(page).toContainText('Capo 2 on acoustic.');
    await shot(app, info, '33-admin');
    await barFits(app, ['Practice', 'Editor', 'Options']);

    await app.setRole('member');
    await openRepertoire(app);
    await openSong(app, 'Paper Boats');
    await expect(songPage(app).getByRole('button', { name: app.t('Editor'), exact: true })).toHaveCount(0);
    await expect(songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) })).toBeVisible();
    await shot(app, info, '33-member');
    // Members: Suggest a change where admins have the Editor, if it fits; always in Options.
    const suggest = songPage(app).getByRole('button', { name: app.t('Suggest a change'), exact: true }).filter({ visible: true });
    await barFits(app, ['Practice', 'Options', ...((await suggest.count()) ? ['Suggest a change'] : [])]);
    await songPage(app).getByRole('button', { name: app.t('Options'), exact: true }).click();
    await app.settle();
    await expect(app.page.locator('[data-action="suggest"]')).toBeInViewport({ ratio: 0.99 });
  });

  test('@smoke 34 the editor opens in the song page; X asks, then back on the song', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openEditor(app, 'Paper Boats');
    // In the page, not a sheet stacked over it.
    await expect(songPage(app).getByTestId('song-editor')).toBeVisible();
    await ed.getByRole('textbox', { name: app.t('Title'), exact: true }).fill('Paper Boats (live)');
    await shot(app, info, '34');
    // On the Duo the back button sits in the rail, outside the editor: look on the whole page.
    await app.page.getByRole('button', { name: app.t('Back to the song'), exact: true }).filter({ visible: true }).first().click();
    const ask = app.page.getByRole('dialog', { name: app.t('Save your changes?') });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: app.t('Discard'), exact: true }).click();
    await app.settle();
    await expect(editor(app)).toHaveCount(0);
    await expect(songPage(app).getByRole('heading', { name: 'Paper Boats' })).toBeVisible();

    // Save also brings me back to the song, saved.
    await songPage(app).getByRole('button', { name: app.t('Editor'), exact: true }).click();
    await editor(app).getByRole('textbox', { name: app.t('Artist'), exact: true }).fill('June C.');
    await saveButton(editor(app), app).click();
    await app.settle();
    await expect(editor(app)).toHaveCount(0);
    await expect(songPage(app)).toContainText('June C.');
    expect((await song(app, 'Paper Boats')).artist).toBe('June C.');
  });

  test('@smoke 35 Easy: title, artist, lyrics and chords, recording, one Save', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openEditor(app, 'Ferry Lights');
    await expect(mode(ed, app, 'Easy')).toHaveAttribute('aria-pressed', 'true');
    await expect(ed.getByRole('textbox', { name: app.t('Title'), exact: true })).toHaveValue('Ferry Lights');
    await expect(ed.getByRole('textbox', { name: app.t('Artist'), exact: true })).toBeVisible();
    await expect(ed.getByRole('group', { name: app.t('Lyrics and chords') })).toContainText(app.t('Tap a word to add a chord'));
    await expect(ed.getByTestId('slot-recording')).toBeVisible();
    await expect(saveButton(ed, app)).toHaveCount(1);
    // The rest is in Expert, each in one place: no BPM here.
    await expect(ed.getByRole('textbox', { name: app.t('BPM'), exact: true })).toHaveCount(0);
    await shot(app, info, '35');

    // Expert: the BPM lives in Timing only.
    await mode(ed, app, 'Expert').click();
    for (const name of ['Words', 'Chords', 'Structure', 'Voices', 'Timing']) {
      await tab(ed, app, name).click();
      await expect(ed.getByRole('textbox', { name: app.t('BPM'), exact: true })).toHaveCount(name === 'Timing' ? 1 : 0);
    }
  });

  test('@smoke 50 no recording yet: four ways to add one, YouTube in its own field', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openEditor(app, 'Paper Boats');
    const ways = ed.getByRole('group', { name: app.t('Add a recording') });
    await expect(ways.getByRole('button')).toHaveCount(4);
    await ways.getByRole('button', { name: new RegExp(`^${app.t('YouTube')}`) }).click();
    const field = ed.getByRole('textbox', { name: app.t('YouTube video'), exact: true });
    // Opened by a tap: it has the focus and shows whole, above Save.
    await expect(field).toBeFocused();
    await app.settle();
    const box = (await field.boundingBox())!;
    const save = (await saveButton(ed, app).boundingBox())!;
    expect(box.y + box.height, 'the field shows above Save').toBeLessThanOrEqual(save.y);
    await expect(field).toBeInViewport({ ratio: 0.99 });
    await field.fill('https://youtu.be/abcdefghijk');
    await shot(app, info, '50-editor');
    await saveButton(ed, app).click();
    await expect.poll(() => song(app, 'Paper Boats')).toMatchObject({ youtube_url: 'https://youtu.be/abcdefghijk' });
  });

  test('@smoke 36 Expert: the same draft, with Words, Chords, Structure, Voices and Timing', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openEditor(app, 'Harbor Lights');
    await ed.getByRole('textbox', { name: app.t('Title'), exact: true }).fill('Harbor Lights (slow)');
    await mode(ed, app, 'Expert').click();
    for (const name of ['Words', 'Chords', 'Structure', 'Voices', 'Timing']) await expect(tab(ed, app, name)).toBeVisible();
    // What Easy typed is here: one draft.
    await tab(ed, app, 'Words').click();
    await expect(ed.getByRole('textbox', { name: app.t('Title'), exact: true })).toHaveValue('Harbor Lights (slow)');
    await tab(ed, app, 'Timing').click();
    await ed.getByRole('textbox', { name: app.t('BPM'), exact: true }).fill('72');
    await mode(ed, app, 'Easy').click();
    await mode(ed, app, 'Expert').click();
    await tab(ed, app, 'Timing').click();
    await expect(ed.getByRole('textbox', { name: app.t('BPM'), exact: true })).toHaveValue('72');
    // Structure: one row per section, with its bars and chords.
    await tab(ed, app, 'Structure').click();
    const rows = ed.getByRole('list', { name: app.t('Structure') }).getByRole('listitem');
    await expect(rows.first()).toContainText(new RegExp(app.t('{n} bars', { n: 999 }).replace('999', '\\d+')));
    await shot(app, info, '36');
  });

  test('@smoke 37 placing chords: Save stays visible and says the chords are saved', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openEditor(app, 'Paper Boats');
    const words = ed.getByRole('group', { name: app.t('Lyrics and chords') });
    await words.locator('[data-word]').filter({ hasNotText: /^$/ }).nth(1).click();
    await ed.getByRole('group', { name: app.t('Chords of the song') }).getByRole('button').first().click();
    // A word is still selected: Save is there.
    await expect(saveButton(ed, app)).toBeVisible();
    await expect(saveButton(ed, app)).toBeEnabled();
    // The word tapped shows above the picker, on every screen.
    await expect
      .poll(() =>
        words.locator('[data-word][aria-pressed="true"]').evaluate((w) => {
          const r = w.getBoundingClientRect();
          return [r.top + 4, r.bottom - 4].every((y) => w.contains(document.elementFromPoint(r.left + r.width / 2, y)));
        }),
      )
      .toBe(true);
    await shot(app, info, '37');
    await saveButton(ed, app).click();
    await expect(app.page.getByText(app.t('Chords saved')).first()).toBeVisible();
    await expect(editor(app)).toHaveCount(0);
  });

  test('@smoke 41 tempo, time signature and count-in are saved together; another tab keeps them', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openEditor(app, 'Ferry Lights');
    await mode(ed, app, 'Expert').click();
    await tab(ed, app, 'Timing').click();
    await ed.getByRole('textbox', { name: app.t('BPM'), exact: true }).fill('133');
    await ed.getByRole('button', { name: app.t('Time signature {time}', { time: '6/8' }), exact: true }).click();
    await ed.getByRole('button', { name: app.t('2 bars'), exact: true }).click();
    await tab(ed, app, 'Words').click();
    await tab(ed, app, 'Timing').click();
    await expect(ed.getByRole('textbox', { name: app.t('BPM'), exact: true })).toHaveValue('133');
    await expect(ed.getByRole('button', { name: app.t('2 bars'), exact: true })).toHaveAttribute('aria-pressed', 'true');
    await shot(app, info, '41');
    await saveButton(ed, app).click();
    await expect.poll(() => song(app, 'Ferry Lights')).toMatchObject({ bpm: 133, time_signature: '6/8', count_in_bars: 2 });
  });

  test('@smoke 42 a save that fails says so right above Save, and the editor stays open', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openEditor(app, 'Paper Boats');
    await mode(ed, app, 'Expert').click();
    await tab(ed, app, 'Words').click();
    await ed.getByRole('button', { name: app.t('Learning'), exact: true }).click();
    await app.page.evaluate(() => ((window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { songs: 'fail' }));
    await saveButton(ed, app).click();
    const err = ed.getByRole('alert').filter({ hasText: app.t('Not saved. Nothing is lost.') });
    await expect(err).toBeVisible();
    await expect(err).toBeInViewport();
    const e = (await err.boundingBox())!;
    const s = (await saveButton(ed, app).boundingBox())!;
    expect(e.y + e.height).toBeLessThanOrEqual(s.y + 1);
    await expect(editor(app)).toBeVisible();
    // Said once: not over the list too (wide screens show both).
    await expect(app.page.getByText(app.t('Could not update the song'))).toHaveCount(0);
    await shot(app, info, '42');
    // Try again once the server answers: saved, back on the song.
    await app.page.evaluate(() => ((window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {}));
    await err.getByRole('button', { name: app.t('Try again'), exact: true }).click();
    await expect(editor(app)).toHaveCount(0);
    await expect.poll(async () => (await song(app, 'Paper Boats')).status).toBe('learning');
  });

  test('@smoke 45 files on the song page: name, type and where each is used', async ({ app }, info) => {
    await app.editDb((db) => {
      const s = db.songs.find((x) => x.title === 'Ferry Lights')!;
      s.chart_url = 'sb://song-files/demo-fixtures/tempo/ferry-lights-score.pdf';
    });
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    const files = songPage(app).getByRole('list', { name: app.t('Files') });
    await files.scrollIntoViewIfNeeded();
    await expect(files).toContainText('hudson-line-track.m4a');
    await expect(files).toContainText(`${app.t('Recording')} · ${app.t('Practice, Live, rehearsals')}`);
    await expect(files).toContainText('ferry-lights-score.pdf');
    await expect(files).toContainText(`${app.t('Score')} · ${app.t('Practice, Live, rehearsals')}`);
    await expect(files).not.toContainText(app.t('Uploaded'));
    await expect(songPage(app).getByRole('button', { name: app.t('Add a file'), exact: true })).toBeVisible();
    await expect(files.getByRole('button', { name: /\|/ })).toHaveCount(0);
    await expect(files).not.toContainText('|');
    await shot(app, info, '45');
  });

  test('@smoke 251 two admins on the same song: their note is not wiped', async ({ app }, info) => {
    await openRepertoire(app);
    const ed = await openEditor(app, 'Paper Boats');
    await mode(ed, app, 'Expert').click();
    await tab(ed, app, 'Words').click();
    await ed.getByRole('textbox', { name: app.t('Band notes'), exact: true }).fill('Slow intro');
    // Marta saves her note meanwhile, on her phone.
    await app.page.evaluate(() => {
      const db = (globalThis as unknown as { __bwDemoDb: () => { songs: Record<string, unknown>[] } }).__bwDemoDb();
      const s = db.songs.find((x) => x.title === 'Paper Boats')!;
      Object.assign(s, { notes: 'Start on the bass', updated_at: new Date(Date.now() + 1000).toISOString(), updated_by: '10000002-0000-4000-8000-000000000002' });
    });
    await saveButton(ed, app).click();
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
