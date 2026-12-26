import { test, expect, type App } from '../fixtures';
import { eventDetail, openEvent, SEED } from '../support/flows';
import { cutText } from '../support/largeText';
import { textZoom } from '../support/textZoom';
import type { Locale } from '../support/i18n';

/**
 * Final review, Dec 26. On the smallest phone, in the languages with the longest words, and with the phone's text
 * at its largest: Next up's three buttons on one line, the place of today's gig readable, every hour whole, the
 * entry pages' titles whole.
 */
test.skip(() => test.info().project.name !== 'phone-portrait', 'phone widths, set here');

const width = async (app: App, w: number, h = 740) => {
  await app.page.setViewportSize({ width: w, height: h });
  await app.page.evaluate(() => document.fonts.ready);
  await app.settle();
};
/** The words of the page's titles that end past the screen. */
const pastTheEdge = (app: App) => app.page.evaluate(() => [...document.querySelectorAll('h1')].filter((h) => h.getBoundingClientRect().width > 0).flatMap((h) => {
  const words = document.createRange();
  words.selectNodeContents(h);
  return Math.max(...[...words.getClientRects()].map((r) => r.right)) > window.innerWidth ? [h.textContent ?? ''] : [];
}));

for (const lang of ['en', 'de', 'es', 'fr'] as Locale[]) {
  test.describe(lang, () => {
    test.use({ lang });

    test('Next up on the day: Live, Open and Directions on one line, 320 to 430', async ({ app }) => {
      const row = app.page.getByTestId('next-up').locator('[data-card-primary]').locator('..');
      for (const w of [320, 360, 390, 402, 412, 430]) {
        await width(app, w);
        const tops = await row.locator('button').evaluateAll((all) => all.map((b) => Math.round(b.getBoundingClientRect().top)));
        expect(tops, `at ${w}`).toHaveLength(3);
        expect(new Set(tops).size, `one line at ${w}: ${tops}`).toBe(1);
      }
      await expect(row.getByRole('button', { name: app.t('Directions'), exact: true })).toBeVisible();
    });

    test('today’s gig at 320: the place keeps room for its words', async ({ app }) => {
      await width(app, 320);
      await openEvent(app, SEED.gigToday);
      const card = eventDetail(app).getByTestId('gig-day-card').filter({ visible: true }).first();
      const name = card.getByText('Aurora Rooftop', { exact: true });
      expect((await name.boundingBox())!.width).toBeGreaterThanOrEqual(120);
    });

    test('the entry pages with the text at its largest: titles whole', async ({ app }) => {
      await textZoom(app.page, 2);
      await app.page.addInitScript(() => localStorage.removeItem('bw-demo-session'));
      await app.page.reload();
      await width(app, 320);
      await expect(app.page.locator('.bw-welcome-title')).toBeVisible();
      await expect.poll(() => pastTheEdge(app)).toEqual([]);
      await app.page.getByRole('button', { name: app.t('Sign in'), exact: true }).filter({ visible: true }).click();
      await app.page.getByRole('button', { name: app.t('Forgot password?') }).filter({ visible: true }).click();
      await expect(app.page.getByRole('heading', { name: app.t('Reset password') })).toBeVisible();
      await expect.poll(() => pastTheEdge(app)).toEqual([]);
    });
  });
}

test('today’s gig with the text at its largest: every hour whole', async ({ app }) => {
  await textZoom(app.page, 2);
  await app.page.reload();
  await width(app, 390, 844);
  await openEvent(app, SEED.gigToday);
  const times = eventDetail(app).getByTestId('gig-day-card').filter({ visible: true }).first().locator('ol');
  expect(await cutText(times)).toEqual([]);
  const ends = await times.locator('li').evaluateAll((all) => all.map((li) => { const r = document.createRange(); r.selectNodeContents(li); return Math.round(r.getBoundingClientRect().right - li.getBoundingClientRect().right); }));
  expect(Math.max(...ends)).toBeLessThanOrEqual(1);
});
