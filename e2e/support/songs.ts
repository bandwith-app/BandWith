import { expect, type Locator } from '@playwright/test';
import type { App } from '../fixtures';
import { hubRow, openHub } from './hub';

/** Settings, then Repertoire: the hub's own row (Home's tile under it has the same name). */
export async function openRepertoire(app: App) {
  await openHub(app);
  await hubRow(app, 'Repertoire').click();
  await app.settle();
}

/** Whose songs: the chips under the title, or on two columns the button beside Back. Nothing to do where there is one place only. */
export async function pickPlace(app: App, name: string) {
  const button = app.page.getByTestId('place-button').filter({ visible: true });
  if (await button.count()) {
    if (((await button.textContent()) ?? '').trim().toLowerCase() !== name.toLowerCase()) {
      await button.click();
      await app.page.getByTestId('place-sheet').getByRole('button', { name, exact: true }).click();
      await expect(app.page.getByTestId('place-sheet')).toHaveCount(0);
    }
    await expect(button).toHaveText(name);
  } else {
    const chip = app.page.getByRole('tablist', { name: app.t('Whose songs') }).filter({ visible: true }).getByRole('tab', { name, exact: true });
    if (!(await chip.count())) return;
    if ((await chip.first().getAttribute('aria-selected')) !== 'true') await chip.first().click();
    await expect(chip.first()).toHaveAttribute('aria-selected', 'true');
  }
  await app.settle();
}

/** The open song page (Part U · U2.4). */
export const songPage = (app: App) => app.page.getByTestId('song-page').filter({ visible: true });

/** Tap a song in Repertoire: its page opens (phone full screen, tablet/Duo beside the list). */
export async function openSong(app: App, title: string) {
  await app.page.getByTestId('rep-song-row').filter({ hasText: title, visible: true }).first().click();
  await app.settle();
  await expect(songPage(app)).toBeVisible();
}

const starts = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

/** The song page's menus: always there on two columns and in Laptop pose, else the arrow under the song brings them. */
export async function openSongMenus(app: App) {
  const options = songPage(app).getByRole('button', { name: app.t('Options'), exact: true });
  // They can come by themselves meanwhile (a recording that won't play): then the way in is under them.
  await expect(async () => {
    if (!(await options.isVisible())) await songPage(app).locator('[data-way-in]').click({ timeout: 1500 });
    await expect(options).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 10_000 });
}

/** On a tablet on its side and on a computer a song played or tapped takes the whole window (3.35): this brings its list back, and stops it. */
export const wholeWindow = async (app: App) => (await songPage(app).locator('xpath=self::*[contains(concat(" ", @class, " "), " bw-song-full ")]').count()) > 0;
export async function backToList(app: App) {
  if (!(await wholeWindow(app))) return;
  await openSongMenus(app);
  const list = songPage(app).getByRole('button', { name: app.t('Back to the list'), exact: true });
  // In a setlist its arrow is Back, as on a phone: the setlist plays on.
  if (!(await list.isVisible())) return;
  await list.click();
  await expect.poll(() => wholeWindow(app)).toBe(false);
  await app.settle();
}

/** The song page's Options, open. */
export async function openSongOptions(app: App) {
  await openSongMenus(app);
  await songPage(app).getByRole('button', { name: app.t('Options'), exact: true }).click();
  await app.settle();
  return app.page.getByRole('dialog').filter({ visible: true }).last();
}

/** Ready for Live, in the song page's Options: among the first rows while there is something to fix (`fix`), else in More. */
export async function openReadyRow(app: App, fix = true) {
  const options = await openSongOptions(app);
  if (fix) return options.getByRole('button', { name: starts(app.t('Ready for Live')) });
  await options.getByRole('button', { name: starts(app.t('More', { context: 'song' })) }).click();
  await app.settle();
  return app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: starts(app.t('Ready for Live')) });
}

/** The status is changed where it is read: its chip in Options. */
const STATUS: Record<string, string> = { 'Mark as ready': 'Ready', 'Back to learning': 'Learning', 'Approve · learning': 'Learning' };

/** A song's action from its page's Options, or from More behind them (copy, delete, Ultimate Guitar). */
export async function songAction(app: App, title: string, action: string) {
  await openSong(app, title);
  const options = await openSongOptions(app);
  if (STATUS[action]) {
    await options.locator('[data-status-chip]').click();
    await options.getByRole('tablist', { name: app.t('Status') }).getByRole('tab', { name: app.t(STATUS[action]), exact: true }).click();
    await app.settle();
    return;
  }
  // From its start: a row with a hint has the hint in its name.
  const row = options.getByRole('button', { name: starts(app.t(action)) }).first();
  if (await row.count()) await row.click();
  else {
    await options.getByRole('button', { name: starts(app.t('More', { context: 'song' })) }).click();
    await app.settle();
    await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: starts(app.t(action)) }).first().click();
  }
  await app.settle();
}

/** The song page's editor: one, with Details, Lyrics & chords and Chart (Repertoire 2.0). */
export const songEditor = (app: App) => songPage(app).getByTestId('song-editor');
/** Where to be in it. The five tabs Expert had, by the names the specs know, are places in the three parts. */
export type EditorTab = 'Words' | 'Chords' | 'Structure' | 'Voices' | 'Timing';
const PART: Record<'Easy' | EditorTab, 'details' | 'words' | 'chart'> = { Easy: 'details', Words: 'words', Chords: 'words', Voices: 'words', Structure: 'chart', Timing: 'details' };

export async function editorPart(app: App, part: 'details' | 'words' | 'chart') {
  await songEditor(app).locator(`[data-editor-tabs] [data-tab="${part}"]`).click();
  await expect(songEditor(app)).toHaveAttribute('data-editor', part);
  await app.settle();
}

/** The phone's rarer tools (status, genre, transpose, links): a big screen has them in view. */
export async function openMoreTools(app: App) {
  const more = songEditor(app).locator('button[data-more]');
  if (await more.count()) await more.click();
  await app.settle();
}

/** Track, in Details: the file the band plays over, the door to the song on its bars, the count-in. */
export async function openTempo(app: App) {
  const track = songEditor(app).locator('[data-editor-step="tempo"]');
  await track.scrollIntoViewIfNeeded();
  await app.settle();
  return track;
}

/** The Track page of the open editor: the song's file is listened to first, when its tempo isn't known. */
export async function openTrack(app: App) {
  await (await openTempo(app)).getByRole('button', { name: new RegExp(`^(${app.t('Make the words follow')}|${app.t('Count the song in bars')})`) }).click();
  const page = app.page.getByRole('dialog').filter({ has: app.page.locator('[data-track]') });
  await expect(page).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('button[aria-busy], .animate-spin')).toHaveCount(0, { timeout: 20_000 });
  return page;
}

/** Edit song, from the page that is open, on its Details. */
export async function editOpenSong(app: App) {
  const options = await openSongOptions(app);
  await options.getByRole('button', { name: starts(app.t('Edit song')) }).first().click();
  await app.settle();
  await expect(songEditor(app)).toBeVisible();
  // It opens on what was being read (the words, the chart): Details, for what every test starts from.
  await songEditor(app).locator('[data-tab="details"]').click();
  return songEditor(app);
}

/** The words of an open editor: one box, under the words as they read. */
export const wordsBox = (editor: Locator, app: App) => editor.getByRole('textbox', { name: app.t('Lyrics'), exact: true });
/** One more line at the end of the song, and out of the box: a phone has the editor's parts back. */
export async function addLine(app: App, editor: Locator, line: string) {
  const box = wordsBox(editor, app);
  await box.fill(`${await box.inputValue()}\n${line}`);
  await box.blur();
  await app.settle();
}

/** A member's Suggest a change: the same editor, with Send where the band's own has Save. It opens on the words. */
export async function openSuggest(app: App, title: string) {
  await songAction(app, title, 'Suggest a change');
  await app.settle();
  const editor = songEditor(app);
  await expect(editor.locator('[data-editor-head]')).toContainText(app.t('Your suggestion'));
  return editor;
}

/** Opens a song's page and its editor at a place; returns the editor. */
export async function openSongEditor(app: App, title: string, at: 'Easy' | EditorTab = 'Easy') {
  await openSong(app, title);
  const editor = await editOpenSong(app);
  if (PART[at] !== 'details') await editorPart(app, PART[at]);
  if (at === 'Timing') {
    await openMoreTools(app);
    await openTempo(app);
  }
  return editor;
}

/** What to change: the title and the files are in Details, with the band's note; the words have their own part. */
export type SongSection = 'info' | 'lyrics' | 'files' | 'notes';
export async function editSongSection(app: App, title: string, section: SongSection) {
  return openSongEditor(app, title, section === 'lyrics' ? 'Words' : 'Easy');
}

/** The editor's one Save (it goes back to the song once saved). */
export async function saveSongSection(app: App) {
  await songEditor(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
  await app.settle();
}

/** Opens a song's Track box; returns a step: the tempo, the count-in fields, or a step on the recording. */
export async function openLiveSteps(app: App, title: string) {
  const editor = await openSongEditor(app, title, 'Timing');
  // The BPM is in Details with the key: `tempo` is the whole part of the page.
  return (step: 'tempo' | 'count' | 'changes' | 'parts' | 'timing') => (step === 'tempo' || step === 'count' ? editor : editor.locator(`[data-editor-step="${step}"]`));
}

/** Plays the song's recording from its row in Files (Options → Files): the sheet closes and it plays on the page. */
export async function playRecording(app: App) {
  const options = await openSongOptions(app);
  await options.getByRole('button', { name: starts(app.t('Files')) }).first().click();
  await app.settle();
  const play = new RegExp(`^${app.t('Play').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · `);
  await app.page.getByRole('list', { name: app.t('Files'), exact: true }).filter({ visible: true }).getByRole('button', { name: play }).first().click();
}

/**
 * The page's own player: its one Play button (`data-play` says what it is doing) and, while it plays, Stop and the position.
 * Play is in the row with the views; on the Duo in Laptop pose it is wide, at the foot of the Deck, between Previous and
 * Next. One button, wherever it is.
 */
export const PLAY = ':is([data-main-row], [data-deck]) [data-play]';
export const pagePlay = (app: App) => songPage(app).locator(PLAY);
/** Previous (-1) and Next (1) of a setlist's song: over the views, or beside that wide Play. */
export const turnTo = (app: App, dir: 1 | -1) => songPage(app).locator(`:is([data-set-row], [data-deck]) [data-turn="${dir}"]`);
export const transport = (app: App) => songPage(app).locator('[data-song-transport]');

/** Play, from the menu; the count-in over, it is playing. */
export async function playOnPage(app: App) {
  await openSongMenus(app);
  await pagePlay(app).click();
  await expect(songPage(app).locator('[data-song-count]')).toHaveCount(0, { timeout: 20_000 });
  await openSongMenus(app);
  await expect(pagePlay(app)).toHaveAttribute('data-play', 'playing', { timeout: 20_000 });
}

/** The players a finger can reach now, the song page's or the small one (a covered page's isn't one): which song, and whether it sounds. */
export const playersOnScreen = (app: App) =>
  app.page.evaluate(([pause, play]) => {
    const reached = (el: Element) => {
      const r = el.getBoundingClientRect();
      const hit = r.width && r.height ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      return !!hit && el.contains(hit);
    };
    return [...document.querySelectorAll('[data-song-transport], .bw-mini-player, [data-docked]')].filter(reached).map((el) => {
      const page = el.closest('[data-testid="song-page"]');
      return page
        ? { song: page.querySelector('h1')?.textContent ?? '', sounds: page.querySelector<HTMLElement>(play)?.dataset.play === 'playing' }
        : { song: el.querySelector('.bw-label-md')?.textContent ?? '', sounds: [...el.querySelectorAll('button')].some((b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === pause) };
    });
  }, [app.t('Pause'), PLAY] as const);
