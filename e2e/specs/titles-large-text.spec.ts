import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { escapeRe, openCreate, openEvent, SEED } from '../support/flows';
import { hubRow, openChatTab, openHub } from '../support/hub';
import { brokenTitles, cutText } from '../support/largeText';
import { openRepertoire, openSong, openSongMenus, songPage } from '../support/songs';
import { textZoom } from '../support/textZoom';

/**
 * The phone's text at its largest, enlarged the way the Android app does it (support/textZoom.ts): a title goes
 * on a new line between its words, never inside one ("SUPERS / TITION"); it gets smaller instead.
 */
test.beforeEach(async ({ app }) => {
  // The app is open already: from here on every page load has the larger text.
  await textZoom(app.page, 2);
  await app.page.reload();
  await expect(app.page.locator('body')).toHaveClass(/bw-large-text/);
  await app.settle();
});
/** The words of a tab's title end before the first button of its header. */
const titleClear = (head: Locator) => head.evaluate((el) => {
  const words = document.createRange();
  words.selectNodeContents(el.querySelector('h1')!);
  const right = Math.max(...Array.from(words.getClientRects()).map((r) => r.right));
  const buttons = Array.from(el.closest('header')!.querySelectorAll('button')).map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0);
  return buttons.length > 0 && buttons.every((b) => right <= b.left);
});
const wholeTitles = (app: App) => expect.poll(() => brokenTitles(app.page)).toEqual([]);

test('@smoke Repertoire and a song page: names whole, the open menu too', async ({ app }) => {
  await openRepertoire(app);
  await wholeTitles(app);
  await openSong(app, 'Superstition');
  await expect(songPage(app)).toBeVisible();
  await wholeTitles(app);
  await openSongMenus(app);
  await wholeTitles(app);
});

test('@smoke Chat: the title clear of its buttons, a chat with its name whole', async ({ app }) => {
  await openChatTab(app);
  await wholeTitles(app);
  const head = app.page.locator('[data-tab-head]').filter({ visible: true });
  if (await head.count()) expect(await cutText(head.first())).toEqual([]);
  await app.page.getByRole('button', { name: new RegExp(`^${SEED.gigToday}(,|$)`) }).filter({ visible: true }).first().click();
  await expect(app.page.locator('[data-chat-name]')).toHaveText(SEED.gigToday);
  await wholeTitles(app);
});

test('@smoke a gig: the forecast, the place and the night’s times each on their own', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await wholeTitles(app);
  const times = app.page.locator('[data-times-row]').filter({ visible: true });
  if (await times.count()) expect(await cutText(times.first())).toEqual([]);
  const place = app.page.locator('[data-place-row]').filter({ visible: true });
  if (await place.count()) expect(await cutText(place.first())).toEqual([]);
});

test('@smoke a gig on another day: the weekday and the month beside the big date keep their air', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  // The big date: the weekday and the month keep their air, no taller together than the number beside them allows.
  const words = app.page.locator('[data-big-word]').filter({ visible: true });
  const [day, month] = await Promise.all([0, 1].map((i) => words.nth(i).evaluate((el) => ({ size: parseFloat(getComputedStyle(el).fontSize), top: el.getBoundingClientRect().top }))));
  expect(day.size, 'one size for both').toBe(month.size);
  // As large as at the normal text (BigDate: 44, 36, 28 or 22 px): it had shrunk to 15.
  expect([44, 36, 28, 22], 'the size of the normal text').toContain(Math.round(day.size));
  expect(month.top - day.top, 'the month clear of the weekday').toBeGreaterThanOrEqual(day.size * 0.8);
});

test('Calendar and Band', async ({ app }) => {
  await app.tab('Calendar');
  await app.settle();
  await wholeTitles(app);
  // The title clear of the buttons beside it, on top and scrolled down.
  const head = app.page.locator('[data-tab-head]').filter({ visible: true });
  if (await head.count()) {
    await expect.poll(() => titleClear(head.first())).toBe(true);
    await app.page.getByTestId('date-row').filter({ visible: true }).last().scrollIntoViewIfNeeded();
    await app.settle();
    await expect.poll(() => titleClear(head.first())).toBe(true);
    await app.page.locator('[data-month-name]').filter({ visible: true }).first().scrollIntoViewIfNeeded();
  }
  const month = app.page.locator('[data-month-name]').filter({ visible: true }).first();
  await expect(month).toHaveText(/2026/);
  expect(await month.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'the month and its year, no "…"').toBe(true);
  await app.tab('Settings');
  await app.settle();
  await wholeTitles(app);
});

test('New personal gig: its name and its button whole', async ({ app }) => {
  await openCreate(app, 'New personal gig');
  const form = app.page.getByRole('dialog', { name: app.t('New personal gig') });
  await expect(form).toBeVisible();
  await wholeTitles(app);
  // "Add personal …" said half of it.
  expect(await form.locator('#personal-gig-title').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await cutText(form.getByRole('button', { name: app.t('Create personal gig') }))).toEqual([]);
});

// Third walk: on a small phone "Delete account?" broke inside the word.
for (const lang of ['en', 'de'] as const) {
  test.describe(`a small phone, ${lang}`, () => {
    test.use({ lang });
    test('Delete account?: the question whole', async ({ app }) => {
      await app.page.setViewportSize({ width: 360, height: 780 });
      await openHub(app, 'you');
      await hubRow(app, 'Settings & account').click();
      await app.settle();
      await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Privacy & account'))}`) }).filter({ visible: true }).first().click();
      await app.settle();
      await app.page.getByRole('button', { name: app.t('Delete account'), exact: true }).filter({ visible: true }).first().click();
      await expect(app.page.getByRole('dialog', { name: app.t('Delete account?') })).toBeVisible();
      await wholeTitles(app);
    });
  });
}

test('New gig: its month, "3/5" whole inside each day', async ({ app }) => {
  await openCreate(app, 'New gig');
  const days = app.page.locator('[data-bw-heatmap]').filter({ visible: true, has: app.page.locator('.bw-heat-count') }).first();
  await expect(days.locator('.bw-heat-count').first()).toBeVisible();
  await wholeTitles(app);
  expect((await cutText(days)).filter((x) => x.startsWith('out of its button'))).toEqual([]);
});
