import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import type { App } from '../fixtures';

/** Digital scores (320) in the demo: `?demo-fixture=scores`, "Night Ferry" with six parts. */
export const SCORE_FILE = fileURLToPath(new URL('../assets/scores/night-ferry.musicxml', import.meta.url));

export async function openWithScores(app: App) {
  // Every page of the test: a bandmate's too.
  await app.page.context().route('**/e2e/assets/scores/*', (r) => r.fulfill({ body: readFileSync(SCORE_FILE), contentType: 'application/xml' }));
  await app.open('/?demo-fixture=scores');
}

/** The Score view on screen, drawn. */
export async function drawnScore(app: App, part: string) {
  const pane = app.page.getByTestId('score-pane').filter({ visible: true }).last();
  await expect(pane).toHaveAttribute('data-part', part);
  await expect(pane.locator('[data-score-sheet]')).toHaveAttribute('data-score-sheet', 'ready', { timeout: 20_000 });
  await app.settle();
  // Nothing wider than its box: a bar cut off is a bar nobody plays.
  const wide = await pane.locator('[data-score-sheet]').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(wide, 'the score fits its width').toBeLessThanOrEqual(1);
  return pane;
}
