import { expect } from '@playwright/test';
import type { App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { openRepertoire, openSongMenus, openSongOptions, songPage } from '../support/songs';

/** What a hand does in the song's editor and on its page, for the "songs" journey. */
export const starts = (s: string) => new RegExp(`^${escapeRe(s)}`);
/** The editor: a song's, or a new one's. The same screen. */
export const writing = (app: App) => app.page.getByTestId('song-editor').filter({ visible: true }).last();
export const inEditor = (app: App, name: string) => writing(app).getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).first();
export const pad = (app: App) => writing(app).locator('[data-bars-pad]').filter({ visible: true }).last();

export async function part(app: App, to: 'details' | 'words' | 'chart') {
  const tab = writing(app).locator(`[data-editor-tabs] [data-tab="${to}"]`);
  // While something is being written its tools stand over the tabs: Done puts them away.
  for (let i = 0; i < 3 && !(await tab.isVisible()); i++) {
    await inEditor(app, 'Done').click();
    await app.settle();
  }
  await tab.click();
  await expect(writing(app)).toHaveAttribute('data-editor', to);
  await app.settle();
}
export async function openAdd(app: App) {
  await toRepertoire(app);
  await app.page.getByRole('button', { name: starts(app.t('Add song')) }).filter({ visible: true }).first().click();
  await expect(app.page.getByTestId('song-add-page')).toBeVisible();
  await app.settle();
}
export async function writeWords(app: App, words: string) {
  await part(app, 'words');
  const box = writing(app).getByRole('textbox', { name: app.t('Lyrics'), exact: true });
  await box.fill(words);
  await app.settle();
}
/** A word is picked with Chord on: then a chord or a sign goes over it. */
export async function pickWord(app: App, at: string) {
  const word = writing(app).locator(`[data-place="${at}"]`);
  // With a word picked the pad stands where the button was: the next word is only tapped.
  if (!(await word.count())) {
    const on = writing(app).locator('[data-chord-button]').filter({ visible: true }).first();
    if (!(await on.isVisible())) await writing(app).getByRole('textbox', { name: app.t('Lyrics'), exact: true }).focus();
    await on.click();
    await app.settle();
  }
  await word.click();
  await app.settle();
}

/** Picks a file as a hand does: the button opens the phone's own window. */
export async function choose(app: App, press: () => Promise<void>, files: string | string[]) {
  const [chooser] = await Promise.all([app.page.waitForEvent('filechooser'), press()]);
  await chooser.setFiles(files);
  await app.settle();
}
export const AUDIO = 'e2e/assets/tempo/hudson-line-track.m4a';
export const CLICK = 'e2e/assets/tempo/hudson-line-click.m4a';
export const PAGES = ['e2e/assets/pages/ferry-lights.pdf', 'e2e/assets/pages/outro.jpg'];
export async function openTools(app: App) {
  const more = writing(app).locator('button[data-more]').filter({ visible: true });
  if (await more.count()) await more.click();
  await app.settle();
}
/** The recording, and the track the band plays over beside it (335). */
export async function addSounds(app: App, recording: string, track: string) {
  await part(app, 'details');
  await choose(app, () => writing(app).getByRole('group', { name: app.t('Add'), exact: true }).getByRole('button', { name: app.t('Recording'), exact: true }).click(), recording);
  await expect(writing(app).getByTestId('slot-recording')).toBeVisible();
  await openTools(app);
  const tempo = writing(app).locator('[data-editor-step="tempo"]');
  const head = tempo.getByRole('button', { name: starts(app.t('Tempo & track')) });
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await tempo.getByRole('tab', { name: app.t('With a track') }).or(tempo.getByRole('radio', { name: app.t('With a track') })).first().click();
  await app.settle();
  await choose(app, () => inEditor(app, 'Add a backing track').click(), track);
  await expect(writing(app).getByTestId('slot-track')).toBeVisible();
}
/** Its pages: a PDF and a photo, and where each part starts on them (336). */
export async function addPages(app: App, files: string[], total = files.length, places = true) {
  await part(app, 'details');
  await writing(app).locator('[data-pages-input]').setInputFiles(files);
  const box = writing(app).getByTestId('slot-score');
  await expect(box.locator('[data-page] img')).toHaveCount(total, { timeout: 30_000 });
  if (!places) return;
  await box.getByRole('button', { name: starts(app.t('Follow Play')) }).click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Where each part starts') });
  await expect(sheet.locator('canvas').first()).toBeVisible();
  await app.settle();
  const done = sheet.getByText(app.t('All set: the pages follow Play. Tap a part to move it.'));
  for (let i = 0; i < 12 && !(await done.isVisible()); i++) {
    const paper = sheet.locator('[data-page-box]').first();
    const { width, height } = (await paper.boundingBox())!;
    await paper.click({ position: { x: width / 2, y: Math.min(height - 6, 60 + i * 90) } });
    await app.settle();
  }
  await expect(done).toBeVisible();
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await app.settle();
  await expect(box).toContainText(app.t('Every part has its place on the pages'));
}
/** A finger on a word of the song's page. */
export async function tapWord(app: App, word: string, nth = 0) {
  const at = await songPage(app).evaluate(
    (page, [w, n]) => {
      const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
      let left = n as number;
      while (walk.nextNode()) {
        const node = walk.currentNode;
        const parent = node.parentElement!;
        if (!parent.closest('[data-line]')) continue;
        const text = node.textContent ?? '';
        const re = new RegExp(`(^|[^\\p{L}])(${w})(?![\\p{L}])`, 'gu');
        for (let m = re.exec(text); m; m = re.exec(text)) {
          if (left-- > 0) continue;
          const r = document.createRange();
          r.setStart(node, m.index + m[1].length);
          r.setEnd(node, m.index + m[0].length);
          parent.scrollIntoView({ block: 'center' });
          const b = r.getBoundingClientRect();
          return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
        }
      }
      return null;
    },
    [word, nth] as const,
  );
  expect(at, `“${word}” is on the page`).not.toBeNull();
  await app.page.touchscreen.tap(at!.x, at!.y);
  await app.settle();
}
/** My pencil, from Options: everybody has it there. */
export async function openPencil(app: App) {
  await (await openSongOptions(app)).getByRole('button', { name: starts(app.t('My pencil')) }).first().click();
  await expect(app.page.locator('[data-pencil-bar]')).toBeVisible();
  await app.settle();
}
export const tool = async (app: App, k: string) => {
  await app.page.locator(`[data-pencil-bar] [data-tool="${k}"]`).click();
  await app.settle();
};
export async function penDown(app: App) {
  await app.page.locator('[data-pencil-bar]').getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(app.page.locator('[data-pencil-bar]')).toHaveCount(0);
  await app.settle();
}
/** The key I read it in, a step at a time. */
export async function shiftKey(app: App, steps: number) {
  await openSongMenus(app);
  await songPage(app).locator('[data-quick] [data-q="key"]').click();
  const row = songPage(app).locator('[data-quick-open="key"]');
  for (let i = 0; i < Math.abs(steps); i++) await row.getByRole('button', { name: app.t(steps > 0 ? 'Transpose up a semitone' : 'Transpose down a semitone') }).click();
  await row.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await app.settle();
}
export async function openView(app: App, name: 'Lyrics' | 'Chart' | 'Score') {
  await openSongMenus(app);
  await songPage(app).getByRole('tablist', { name: app.t('Song view') }).getByRole('tab', { name: app.t(name), exact: true }).click();
  await app.settle();
}
/** A finger on a bar of its chart, "section:bar". */
export async function tapBar(app: App, at: string) {
  const bar = songPage(app).locator(`[data-cell="${at}"]`).filter({ visible: true }).first();
  await bar.scrollIntoViewIfNeeded();
  const b = (await bar.boundingBox())!;
  await app.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await app.settle();
}
/** The chord over a word becomes another one: "line:word" as it is written. */
export async function putChord(app: App, at: string, chord: string) {
  await pickWord(app, at);
  const field = writing(app).getByRole('textbox', { name: starts(app.t('New chord')) });
  await field.fill(chord);
  await field.press('Enter');
  await app.settle();
}
export async function putSign(app: App, at: string, sign: string) {
  await pickWord(app, at);
  await inEditor(app, 'Signs').click();
  await app.settle();
  await writing(app).getByRole('group', { name: app.t('Signs for the band') }).getByRole('button', { name: app.t(sign), exact: true }).click();
  await app.settle();
}
export const songState = (app: App) => songPage(app).getByTestId('my-song-state');
/** Its buttons are at its foot, outside its list: the whole sheet. */
export const bandsSheet = (app: App) => app.page.getByRole('dialog').filter({ has: app.page.getByTestId('song-bands-sheet') });
/** The list of songs, from wherever the app is: a song's page goes back to it, else from the tabs. */
export async function toRepertoire(app: App) {
  const row = app.page.getByTestId('rep-song-row').filter({ visible: true }).first();
  if (await songPage(app).count()) {
    await openSongMenus(app);
    await songPage(app).getByRole('button', { name: app.t('Back'), exact: true }).first().click();
    await expect(songPage(app)).toHaveCount(0);
    await app.settle();
  }
  if (!(await row.isVisible())) await openRepertoire(app);
}
/** The setlists of the Repertoire, and one of them open. */
export async function openSet(app: App, name: string) {
  await toRepertoire(app);
  await app.page
    .getByRole('tab', { name: starts(app.t('Setlists')) })
    .or(app.page.getByRole('button', { name: starts(app.t('Setlists')) }))
    .filter({ visible: true })
    .first()
    .click();
  await app.settle();
  await app.page.getByRole('button').filter({ hasText: name, visible: true }).first().click();
  await expect(app.page.getByRole('button', { name: app.t('Play setlist'), exact: true })).toBeVisible();
  await app.settle();
}
/** A song of the setlist open now, from its row (its name is also in what the setlist says of itself). */
export async function openFromSet(app: App, title: string) {
  await app.page.getByRole('list', { name: app.t('Setlist'), exact: true }).filter({ visible: true }).getByRole('button', { name: new RegExp(`^\\d+\\s+${title}`) }).first().click();
  await expect(songPage(app)).toBeVisible();
  await app.settle();
}
/** The chords over the words on the song's page, in the order they are read. */
export const chordsRead = async (app: App) => (await songPage(app).locator('[data-line] .bw-chord').filter({ visible: true }).allInnerTexts()).map((c) => c.trim());
