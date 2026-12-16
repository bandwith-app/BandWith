import { test, expect, type App } from '../fixtures';
import { escapeRe, isWide, openCreate } from '../support/flows';

/**
 * The date picker's month moves with a swipe, like the Calendar tab, and the
 * arrows still work (owner, Dec 15: "it must be swipeable like the CALENDAR").
 * One carousel for both (src/app/components/ui/MonthCarousel.tsx).
 * The demo clock is Nov 16, 2026.
 */

async function openQuoteDateSheet(app: App) {
  await openCreate(app, 'New quote');
  await app.page.getByPlaceholder(app.t('Client full name')).filter({ visible: true }).first().fill('Emma Parker');
  if (!(await isWide(app))) {
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('NEXT'))}$`, 'i') }).filter({ visible: true }).last().click();
    await app.settle();
  }
  // A new quote starts on today (Mon, Nov 16, 2026 in the demo).
  await app.page.getByRole('button', { name: /Nov 16, 2026/ }).filter({ visible: true }).first().click();
  const sheet = app.page.locator('.bw-picker').last();
  await expect(sheet).toBeVisible();
  await app.settle();
  return sheet;
}

/** Drags across the month grid by `fraction` of its width (negative = to the left). */
async function swipe(app: App, grid: ReturnType<App['page']['locator']>, fraction: number, slow = false, wait = true) {
  const box = (await grid.boundingBox())!;
  const y = box.y + box.height / 2;
  const from = box.x + box.width * (fraction < 0 ? 0.8 : 0.2);
  const to = from + box.width * fraction;
  await app.page.mouse.move(from, y);
  await app.page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await app.page.mouse.move(from + ((to - from) * i) / 8, y);
    if (slow) await app.page.waitForTimeout(40);
  }
  // Held still before letting go: no flick.
  if (slow) await app.page.waitForTimeout(250);
  await app.page.mouse.up();
  if (wait) await app.settle();
}

test('the date picker turns months with a swipe and with the arrows', async ({ app }) => {
  const sheet = await openQuoteDateSheet(app);
  const month = (name: string) => sheet.getByText(new RegExp(`^${escapeRe(name)}$`, 'i'));
  const grid = sheet.locator('[data-bw-month-carousel]');
  await expect(month('November 2026')).toBeVisible();

  // A swipe can land while the sheet is still filling in who's free (a busy
  // main thread on a slow runner swallows the drag): swipe again only while
  // the month is still the one it started from, so a swipe that worked is
  // never doubled. The month changes as soon as a swipe ends, so the check
  // never waits for the slide.
  const swipeTo = async (from: string, to: string, fraction: number) => {
    await expect(async () => {
      if (await month(from).isVisible()) await swipe(app, grid, fraction);
      await expect(month(to)).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 15_000 });
  };
  await swipeTo('November 2026', 'December 2026', -0.5);
  // The swipe picked no day: today is still the one chosen.
  await expect(sheet.getByRole('button', { name: /Nov 16/ }).last()).toBeVisible();

  await swipeTo('December 2026', 'November 2026', 0.5);
  await swipeTo('November 2026', 'October 2026', 0.5);

  // A short, slow drag springs back (a quick flick would turn the month).
  await swipe(app, grid, -0.08, true);
  await expect(month('October 2026')).toBeVisible();

  await sheet.getByRole('button', { name: app.t('Next month') }).click();
  await expect(month('November 2026')).toBeVisible();

  // A day of the month on screen is still a tap away.
  await sheet.getByRole('button', { name: /Friday, November 20, 2026/ }).click();
  await expect(sheet).toBeHidden();
  await expect(app.page.getByRole('button', { name: /Nov 20, 2026/ }).filter({ visible: true }).first()).toBeVisible();
});

/**
 * A whole swipe inside one JS task: pointer down, moves and up with no frame in
 * between, as on a phone or CI runner busy enough to drop frames. motion only
 * starts a drag on the frame after a move, so this swipe never becomes one.
 */
async function swipeInOneFrame(grid: ReturnType<App['page']['locator']>, fraction: number) {
  await grid.evaluate((el, f) => {
    const box = el.getBoundingClientRect();
    const y = box.top + box.height / 2;
    const from = box.left + box.width * (f < 0 ? 0.8 : 0.2);
    const to = from + box.width * f;
    const fire = (type: string, x: number, target: EventTarget) =>
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: 'mouse',
          isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y,
        }),
      );
    const start = document.elementFromPoint(from, y) ?? el;
    fire('pointerdown', from, start);
    for (let i = 1; i <= 8; i++) fire('pointermove', from + ((to - from) * i) / 8, start);
    fire('pointerup', to, start);
  }, fraction);
}

/**
 * A drag across frames, then, in the same task as its pointerup, a second
 * swipe faster than a frame: the second swipe lands before motion reports the
 * drag's end (it waits for the next render), as a quick second swipe can on a
 * phone or a busy runner.
 */
async function dragThenSwipeInOneFrame(grid: ReturnType<App['page']['locator']>, fraction: number) {
  await grid.evaluate(async (el, f) => {
    const box = el.getBoundingClientRect();
    const y = box.top + box.height / 2;
    const from = box.left + box.width * (f < 0 ? 0.8 : 0.2);
    const to = from + box.width * f;
    const fire = (type: string, x: number, target: EventTarget, id: number) =>
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'mouse',
          isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y,
        }),
      );
    const nextFrame = () => new Promise(r => requestAnimationFrame(() => r(null)));
    const start = document.elementFromPoint(from, y) ?? el;
    fire('pointerdown', from, start, 1);
    for (let i = 1; i <= 8; i++) {
      await nextFrame();
      fire('pointermove', from + ((to - from) * i) / 8, start, 1);
    }
    await nextFrame();
    await nextFrame();
    fire('pointerup', to, start, 1);
    // Same task: motion has not reported the first drag's end yet.
    const again = document.elementFromPoint(from, y) ?? el;
    fire('pointerdown', from, again, 1);
    for (let i = 1; i <= 8; i++) fire('pointermove', from + ((to - from) * i) / 8, again, 1);
    fire('pointerup', to, again, 1);
  }, fraction);
}

test('a swipe faster than a frame still counts, even while the month is still sliding', async ({ app }) => {
  // CI, Dec 16: on a busy runner the second of two quick swipes was over
  // before the next frame, so motion took it for a tap and the month stayed.
  // And a swipe that lands before motion reports the drag before it (merge
  // queue, Dec 16) was dropped as part of that drag.
  const sheet = await openQuoteDateSheet(app);
  const month = (name: string) => sheet.getByText(new RegExp(`^${escapeRe(name)}$`, 'i'));
  const grid = sheet.locator('[data-bw-month-carousel]');
  await expect(month('November 2026')).toBeVisible();

  // No retries here: a retry would hide the very bug this checks. Every
  // gesture is dispatched inside the page, so none depends on runner timing.
  await swipeInOneFrame(grid, 0.5);
  await app.settle();
  await expect(month('October 2026')).toBeVisible();

  // A drag, then one faster than a frame before the drag has been reported.
  await dragThenSwipeInOneFrame(grid, 0.5);
  await app.settle();
  await expect(month('August 2026')).toBeVisible();

  // The month lands square, not stuck partway, and the arrows still work.
  await expect
    .poll(() =>
      grid.evaluate(el => {
        const panel = el.querySelector('[data-month-active]');
        return panel ? Math.round(Math.abs(panel.getBoundingClientRect().left - el.getBoundingClientRect().left)) : 99;
      }),
    )
    .toBeLessThanOrEqual(1);

  await sheet.getByRole('button', { name: app.t('Next month') }).click();
  await expect(month('September 2026')).toBeVisible();
});
