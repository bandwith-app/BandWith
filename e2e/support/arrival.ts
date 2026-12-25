import { expect } from '@playwright/test';
import type { App } from '../fixtures';
import { escapeRe } from './flows';

/**
 * The first arrival (2.0): after the account, "How do you start?": an invite, a band or no band yet.
 * "Create a band" opens "Your band": its name and what you play are enough for Home.
 */
export const howToStart = (app: App) => app.page.getByRole('heading', { name: new RegExp(escapeRe(app.t('How do you start?')), 'i') }).filter({ visible: true }).first();
export const yourBand = (app: App) => app.page.getByRole('heading', { name: new RegExp(`^${escapeRe(app.t('Your band'))}`, 'i') }).filter({ visible: true }).first();
export const bandName = (app: App) => app.page.getByLabel(app.t('Band name'), { exact: true });
/** A row of "How do you start?": its name starts with the words given. */
export const startWith = (app: App, source: 'I have an invite' | 'Create a band' | 'No band yet') =>
  app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(source))}`, 'i') }).filter({ visible: true }).first();
export const createTheBand = (app: App) => app.page.getByRole('button', { name: app.t('Create the band'), exact: true }).filter({ visible: true }).first();

export async function onHome(app: App) {
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await app.settle();
}

/** "How do you start?" → Create a band → "Your band". */
export async function toYourBand(app: App) {
  await expect(howToStart(app)).toBeVisible({ timeout: 30_000 });
  await startWith(app, 'Create a band').click();
  await expect(yourBand(app)).toBeVisible();
  await app.settle();
}

/** From "Your band", or the choice before it, to Home with a new band. */
export async function makeBand(app: App, name: string, plays = 'Guitar') {
  await expect(howToStart(app).or(yourBand(app)).first()).toBeVisible({ timeout: 30_000 });
  if (await howToStart(app).isVisible()) await toYourBand(app);
  await bandName(app).fill(name);
  await app.page.getByRole('button', { name: app.t(plays), exact: true }).click();
  await createTheBand(app).click();
  await onHome(app);
}
