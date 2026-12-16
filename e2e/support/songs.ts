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

/** A section of the song page (song editor, 12-15): each has its pencil and its sheet. */
export type SongSection = 'info' | 'lyrics' | 'files' | 'notes';
const SECTION_TAB: Partial<Record<SongSection, string>> = { files: 'Audio & files', notes: 'Band notes' };
const SECTION_SHEET: Record<SongSection, string> = {
  info: 'song-info-sheet',
  lyrics: 'song-lyrics-sheet',
  files: 'song-files-sheet',
  notes: 'song-notes-sheet',
};

/** Opens a song's page and a section's sheet with its pencil; returns the sheet's fields. */
export async function editSongSection(app: App, title: string, section: SongSection) {
  await openSong(app, title);
  const tab = SECTION_TAB[section];
  if (tab) await songPage(app).getByRole('tab', { name: app.t(tab), exact: true }).click();
  await songPage(app).locator(`[data-section-edit="${section}"]`).click();
  await app.settle();
  const sheet = app.page.getByTestId(SECTION_SHEET[section]).filter({ visible: true });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** The open section sheet's Save. */
export async function saveSongSection(app: App) {
  await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: app.t('Save'), exact: true }).click();
  await app.settle();
}

/** Opens a song's page on "Get ready for Live"; returns a step's card. */
export async function openLiveSteps(app: App, title: string) {
  await openSong(app, title);
  await songPage(app).getByRole('tab', { name: app.t('Get ready for Live'), exact: true }).click();
  await app.settle();
  await expect(songPage(app).getByTestId('live-section')).toBeVisible();
  return (step: 'recording' | 'tempo' | 'count' | 'changes' | 'parts' | 'timing') => songPage(app).locator(`[data-live-step="${step}"]`);
}
