import { expect } from '@playwright/test';
import type { App } from '../fixtures';
import { escapeRe } from './flows';

/**
 * The first arrival (2.0): after the account, one screen, "Your band". The band's name and what you
 * play are enough for Home; "I have an invite" and "No band yet" are the two other ways in.
 */
export const yourBand = (app: App) => app.page.getByRole('heading', { name: new RegExp(`^${escapeRe(app.t('Your band'))}`, 'i') }).filter({ visible: true }).first();
export const bandName = (app: App) => app.page.getByLabel(app.t('Band name'), { exact: true });
/** A row of "Other ways in": its name starts with the words given. */
export const otherWay = (app: App, source: 'I have an invite' | 'No band yet') =>
  app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(source))}`, 'i') }).filter({ visible: true }).first();
export const goToHome = (app: App) => app.page.getByRole('button', { name: app.t('Go to Home'), exact: true }).filter({ visible: true }).first();

export async function onHome(app: App) {
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await app.settle();
}

/** From "Your band" to Home, with a new band. */
export async function makeBand(app: App, name: string, plays = 'Guitar') {
  await expect(yourBand(app)).toBeVisible({ timeout: 30_000 });
  await bandName(app).fill(name);
  await app.page.getByRole('button', { name: app.t(plays), exact: true }).click();
  await goToHome(app).click();
  await onHome(app);
}
