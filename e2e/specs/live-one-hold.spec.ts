import type { Page } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { SEED } from '../support/flows';
import { WEEKLY } from '../support/live';
import { big, member, openLiveOn, state } from '../support/liveBand';

/**
 * A line held in Live has one answer (Dec 22: "Note on this line" opened over
 * "Sync the band here?"): the leader, while the song plays, is asked to move
 * the band; everyone else, and the leader with the song stopped, gets the note.
 */
const SIZES = ['phone-portrait', 'ipad-portrait', 'duo-book', 'duo-laptop'];

/**
 * Held for a good second, like a finger that waits for an answer; then both windows had time to open.
 * The song scrolls while it plays. A finger keeps the line it touched, the mouse of this test doesn't:
 * when the line slid from under it before the half second a hold takes, it is held again.
 */
async function hold(app: App, page: Page, line: string) {
  for (let left = 3; ; left--) {
    // Folded like a laptop, the song is on the upright half; a copy of it lies under the split.
    const fold = page.locator('.bw-fold-display');
    const el = ((await fold.count()) ? fold : page).locator(`[data-line="${line}"]`).filter({ visible: true }).first();
    const press = await el.evaluateHandle((node) => {
      const seen = { down: Infinity, gone: Infinity };
      window.addEventListener('pointerdown', () => (seen.down = performance.now()), { once: true, capture: true });
      node.addEventListener('pointerleave', () => (seen.gone = Math.min(seen.gone, performance.now())));
      return seen;
    });
    const box = (await el.boundingBox())!;
    await page.mouse.move(box.x + 12, box.y + box.height - 12);
    await page.mouse.down();
    await page.waitForTimeout(1_000);
    await page.mouse.up();
    await page.waitForTimeout(600);
    const { down, gone } = await press.jsonValue();
    const answered = (await note(app, page).count()) + (await ask(page).count()) > 0;
    if (answered || gone - down > 500 || !left) return;
  }
}
const note = (app: App, page: Page) => page.getByRole('dialog', { name: app.t('Note on this line') });
const ask = (page: Page) => page.getByRole('alertdialog');

async function onlyNote(app: App, page: Page) {
  await expect(note(app, page)).toBeVisible();
  await expect(ask(page)).toHaveCount(0);
  await note(app, page).getByRole('button', { name: app.t('Close'), exact: true }).first().click();
  await expect(note(app, page)).toHaveCount(0);
}
async function onlyAsk(app: App, page: Page, question: string) {
  await expect(ask(page)).toHaveCount(1);
  await expect(ask(page)).toContainText(app.t(question));
  await expect(note(app, page)).toHaveCount(0);
  await ask(page).getByRole('button', { name: app.t('Cancel'), exact: true }).click();
  await expect(ask(page)).toHaveCount(0);
}

test.describe('Live: a line held has one answer', () => {
  test.use({ role: 'admin', autoOpen: false });
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, info) => test.skip(!SIZES.includes(info.project.name), 'phone, tablet and the Duo half open'));

  test('@smoke the leader, stopped then playing, and a member', async ({ app }) => {
    test.slow();
    await openLiveOn(app, SEED.gigToday);
    await hold(app, app.page, '0:0');
    await onlyNote(app, app.page);

    await big(app.page).click();
    await state(app.page, 'stop');
    // Past the count-in.
    await expect(app.page.locator('[data-line="1:0"][data-follow-now]').first()).toBeAttached({ timeout: 20_000 });
    await hold(app, app.page, '1:1');
    await onlyAsk(app, app.page, 'Sync the band here?');
    await app.check('gig, playing, after the question');

    const page = await member(app, SEED.gigToday);
    await state(page, 'following');
    await expect(page.locator('[data-line][data-follow-now]').first()).toBeAttached({ timeout: 15_000 });
    const lit = (await page.locator('[data-line][data-follow-now]').first().getAttribute('data-line'))!;
    await hold(app, page, lit);
    await onlyNote(app, page);
    await page.close();
  });

  test('@smoke the leader, paused in a rehearsal', async ({ app }) => {
    test.slow();
    await openLiveOn(app, WEEKLY);
    await big(app.page).click();
    await state(app.page, 'pause');
    await expect(app.page.locator('[data-line="1:0"][data-follow-now]').first()).toBeAttached({ timeout: 20_000 });
    await big(app.page).click();
    await state(app.page, 'paused');
    await hold(app, app.page, '1:1');
    // It waits for the answer (Dec 23: gone after 8 s, a late "Yes" landed on From the top, right under it).
    await app.page.waitForTimeout(9_000);
    await ask(app.page).getByRole('button', { name: app.t('Yes, from here'), exact: true }).click();
    await expect(ask(app.page)).toHaveCount(0);
    await state(app.page, 'paused');
    await expect(app.page.locator('[data-line="1:1"][data-follow-now]').first()).toBeAttached();
    await hold(app, app.page, '1:0');
    await onlyAsk(app, app.page, 'Resume from here?');
    await state(app.page, 'paused');
    await app.check('rehearsal, paused, after the question');
  });
});
