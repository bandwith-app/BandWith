import { expect } from '@playwright/test';
import type { App } from '../fixtures';
import { openHub } from './hub';

/** Settings → Repertoire (the hub's row "Repertoire: 17 songs…", not Home's quick action). */
export async function openRepertoire(app: App) {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Repertoire')}:`, 'i') }).filter({ visible: true }).first().click();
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

/** A song's action from its page's Options (Edit, Mark as ready, Delete…). */
export async function songAction(app: App, title: string, action: string) {
  await openSong(app, title);
  await songPage(app).getByRole('button', { name: app.t('Options'), exact: true }).click();
  await app.page
    .getByRole('dialog')
    .filter({ visible: true })
    .last()
    // Exact: "Edit", not "Edit chords" (a row with a hint, like Delete, adds its hint to the name).
    .getByRole('button', { name: app.t(action), exact: true })
    .first()
    .click();
  await app.settle();
}

/** The song page's editor (block 3, Dec 20): where the 12-15 section sheets were. */
export const songEditor = (app: App) => songPage(app).getByTestId('song-editor');
export type EditorTab = 'Words' | 'Chords' | 'Structure' | 'Voices' | 'Timing';

/** Opens a song's page and its Editor, in Easy or in Expert on a tab; returns the editor. */
export async function openSongEditor(app: App, title: string, at: 'Easy' | EditorTab = 'Words') {
  await openSong(app, title);
  await songPage(app).getByRole('button', { name: app.t('Editor'), exact: true }).click();
  await app.settle();
  const editor = songEditor(app);
  await expect(editor).toBeVisible();
  const mode = editor.getByRole('group', { name: app.t('Editor mode') });
  await mode.getByRole('button', { name: app.t(at === 'Easy' ? 'Easy' : 'Expert'), exact: true }).click();
  if (at !== 'Easy') await editor.getByRole('tablist', { name: app.t('Editor sections') }).getByRole('tab', { name: app.t(at), exact: true }).click();
  await app.settle();
  return editor;
}

/** The old sections (info, lyrics, files, notes) are all on the editor's Words tab now. */
export type SongSection = 'info' | 'lyrics' | 'files' | 'notes';
export async function editSongSection(app: App, title: string, _section: SongSection) {
  return openSongEditor(app, title, 'Words');
}

/** The editor's one Save (it goes back to the song once saved). */
export async function saveSongSection(app: App) {
  await songEditor(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
  await app.settle();
}

/** Opens a song's editor on Timing; returns a step: the tempo, the count-in fields, or a step on the recording. */
export async function openLiveSteps(app: App, title: string) {
  const editor = await openSongEditor(app, title, 'Timing');
  return (step: 'tempo' | 'count' | 'changes' | 'parts' | 'timing') =>
    step === 'tempo' ? editor.locator('[data-editor-step="tempo"]') : step === 'count' ? editor : editor.locator(`[data-live-step="${step}"]`);
}

/** Plays the song's recording from the page's Files (block 3: the Audio & files tab before). */
export async function playRecording(app: App) {
  const play = new RegExp(`^${app.t('Play').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · `);
  await songPage(app).getByRole('list', { name: app.t('Files'), exact: true }).getByRole('button', { name: play }).first().click();
}
