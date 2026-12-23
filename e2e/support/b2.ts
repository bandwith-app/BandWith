import path from 'node:path';
import { expect, type Locator, test } from '@playwright/test';
import type { App } from '../fixtures';

/**
 * Block 2 cases (Dec 20 feedback): leaving a form, messages, couldn't load.
 * Shared steps of b2-leave / b2-messages / b2-load specs.
 */

export type ReadFault = 'fail' | 'empty' | 'slow';
export type WriteFault = 'fail' | 'refuse' | 'zero' | 'keep' | 'slow' | 'hang';

/** Demo reads of these tables fail (or are slow / empty) from the first page load on (dev builds only). */
export const readFaultsFromStart = (app: App, faults: Record<string, ReadFault>) =>
  app.page.addInitScript((f) => {
    (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = f;
  }, faults);

/** Demo reads of these tables fail from now on ({} puts them back). */
export const setReadFaults = (app: App, faults: Record<string, ReadFault>) =>
  app.page.evaluate((f) => {
    (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = f;
  }, faults);

/** Demo writes to these tables fail from now on ({} puts them back). */
export const setWriteFaults = (app: App, faults: Record<string, WriteFault>) =>
  app.page.evaluate((f) => {
    (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = f;
  }, faults);

/** Demo writes fail from the first page load on. */
export const writeFaultsFromStart = (app: App, faults: Record<string, WriteFault>) =>
  app.page.addInitScript((f) => {
    (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = f;
  }, faults);

/**
 * Saves the screen for the comparison with the "Dopo" drawing:
 * e2e/.results/shots/<case>-<name>-<project>.png (CI uploads the folder).
 */
export async function shot(app: App, name: string) {
  await app.settle();
  const info = test.info();
  // The project's outputDir is e2e/.results (playwright.config.ts), whatever the working directory.
  await app.page.screenshot({ path: path.join(info.project.outputDir, 'shots', `${name}-${info.project.name}.png`) });
}

/** The leave question (UnsavedChangesSheet): a dialog named by its title. */
export const question = (app: App, title: string): Locator =>
  app.page.getByRole('dialog', { name: app.t(title), exact: true }).last();

/** The question is up with its buttons: Save / Save draft (if any), Keep editing, Discard. */
export async function expectQuestion(app: App, title: string, save?: 'Save' | 'Save draft' | null): Promise<Locator> {
  const q = question(app, title);
  await expect(q).toBeVisible();
  if (save) await expect(q.getByRole('button', { name: app.t(save), exact: true })).toBeVisible();
  else if (save === null) {
    await expect(q.getByRole('button', { name: app.t('Save'), exact: true })).toHaveCount(0);
    await expect(q.getByRole('button', { name: app.t('Save draft'), exact: true })).toHaveCount(0);
  }
  await expect(q.getByRole('button', { name: app.t('Keep editing'), exact: true })).toBeVisible();
  await expect(q.getByRole('button', { name: app.t('Discard'), exact: true })).toBeVisible();
  await app.settle();
  return q;
}

/** A toast (success/info in the polite region, errors in the assertive one) with these words. */
export const toast = (app: App, text: string | RegExp): Locator =>
  app.page.locator('[data-bw-toast-live] .bw-toast').filter({ hasText: typeof text === 'string' ? app.t(text) : text });

/** A couldn't-load box (LoadFailed) with these words. */
export const loadFailed = (app: App, text: string, scope?: Locator): Locator =>
  (scope ?? app.page).locator('[data-bw-load-failed]').filter({ hasText: app.t(text) }).filter({ visible: true }).first();

/** An error next to its button (ActionError) with these words. */
export const actionError = (app: App, text: string | RegExp, scope?: Locator): Locator =>
  (scope ?? app.page)
    .locator('[data-bw-action-error]')
    .filter({ hasText: typeof text === 'string' ? app.t(text) : text })
    .filter({ visible: true })
    .first();

/** The raw server text the demo returns for a refusal or failure must never reach the screen (case 316). */
export async function expectNoRawServerText(app: App) {
  await expect(app.page.getByText(/row-level security|Simulated server error|42501/i)).toHaveCount(0);
}

/** "Keep editing" closes the question and leaves the form as typed. */
export async function keepEditing(app: App, q: Locator) {
  await q.getByRole('button', { name: app.t('Keep editing'), exact: true }).click();
  await expect(q).toBeHidden();
  await app.settle();
}

/** "Discard" closes the question and the form behind it. */
export async function discardChanges(app: App, q: Locator) {
  await q.getByRole('button', { name: app.t('Discard'), exact: true }).click();
  await expect(q).toBeHidden();
  await app.settle();
}
