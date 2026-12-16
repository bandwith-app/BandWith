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

test('a swipe that starts while the month is still sliding still counts', async ({ app }) => {
  // A busy runner (or a quick thumb) starts the next swipe before the last one
  // has finished sliding: both must count, and the arrows must keep working.
  const sheet = await openQuoteDateSheet(app);
  const month = (name: string) => sheet.getByText(new RegExp(`^${escapeRe(name)}$`, 'i'));
  const grid = sheet.locator('[data-bw-month-carousel]');
  await expect(month('November 2026')).toBeVisible();

  // No retry here: a retry after the slide would hide the very bug this checks
  // (before the fix the second swipe was dropped: October, not September).
  await swipe(app, grid, 0.5, false, false);
  await swipe(app, grid, 0.5, false, false);
  await app.settle();
  await expect(month('September 2026')).toBeVisible();

  await sheet.getByRole('button', { name: app.t('Next month') }).click();
  await expect(month('October 2026')).toBeVisible();
});
