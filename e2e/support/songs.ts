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
