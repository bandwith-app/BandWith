import type { Page } from '@playwright/test';
import { textZoom } from '../support/textZoom';
import { widerFont } from '../support/widerFont';
import { test, expect } from '../fixtures';
import { SEED } from '../support/flows';
import { brokenWords, cutText, largeText } from '../support/largeText';
import { expectPlaying, expectStopped, stopLive, WEEKLY } from '../support/live';
import { holdStop } from '../support/live';
import { big, member, openLiveOn, state, transport } from '../support/liveBand';

/**
 * Pause and go on from there, in rehearsals (owner, Dec 22): the leader's
 * Stop is Pause; paused, Resume (from the start of that bar, counted in) and
 * a smaller From the top. Members read "Paused". A gig keeps Stop and Play.
 */
/** Every button of the transport whole on screen, big enough for a thumb, its words not cut. */
async function fits(page: Page) {
  const bad = await transport(page)
    .locator('button')
    .evaluateAll((all) =>
      // (Paused, From the top has Stop's place.)
      all.filter((b) => b.checkVisibility()).flatMap((b) => {
        const r = b.getBoundingClientRect();
        const name = b.getAttribute('aria-label') ?? b.textContent ?? '';
        const out: string[] = [];
        if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < 0 || r.bottom > innerHeight + 0.5) out.push(`${name}: off screen`);
        if (r.height < 43 || r.width < 43) out.push(`${name}: ${Math.round(r.width)}×${Math.round(r.height)}`);
        const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const q of Array.from(range.getClientRects())) if (q.width && (q.left < r.left + 3 || q.right > r.right - 3 || q.top < r.top - 0.5 || q.bottom > r.bottom + 0.5)) out.push(`${name}: "${n.textContent}" spills`);
        }
        for (const el of Array.from(b.querySelectorAll('*'))) if (getComputedStyle(el).overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1 && !el.classList.contains('sr-only')) out.push(`${name}: "${el.textContent}" cut`);
        return out;
      }),
    );
  expect(bad).toEqual([]);
}

test.describe('Rehearsal: pause, and resume from there', () => {
  test.use({ role: 'admin', autoOpen: false });

  test('@smoke Pause, Resume from that bar, From the top: whole on every screen', async ({ app }) => {
    test.slow();
    await openLiveOn(app, WEEKLY);
    const { page, t } = app;
    await big(page).click();
    await state(page, 'pause');
    await expect(big(page)).toContainText(t('Pause'));
    await fits(page);
    await app.check('rehearsal, playing');
    // Past the first section: a long name under Resume.
    await expect(page.locator('[data-line="1:0"][data-follow-now]').first()).toBeAttached({ timeout: 15_000 });
    await big(page).click();
    await state(page, 'paused');
    const place = await big(page).innerText();
    expect(place).toMatch(new RegExp(`${t('Resume')}[\\s\\S]*\\d`, 'i'));
    await fits(page);
    await app.check('rehearsal, paused');
    // It stands still.
    await page.waitForTimeout(3_000);
    expect(await big(page).innerText()).toBe(place);

    await big(page).click();
    await state(page, 'pause');
    // The same section, not the top of the song.
    await expect(page.locator('[data-line^="1:"][data-follow-now]').first()).toBeAttached();
    await page.waitForTimeout(700);
    await big(page).click();
    await state(page, 'paused');
    await page.waitForTimeout(700);
    await transport(page).getByRole('button', { name: t('From the top'), exact: true }).click();
    await expect(page.locator('[data-line="0:0"][data-follow-now]').first()).toBeAttached({ timeout: 15_000 });
  });

  // "RES…" in the book pose, Dec 23: Options takes room in the bar too.
  for (const lang of ['en', 'de'] as const) {
    test.describe(`paused, in ${lang}`, () => {
      test.use({ lang });
      test('@smoke Resume is a whole word, also with the phone\'s text at 200%', async ({ app }) => {
        test.slow();
        await openLiveOn(app, WEEKLY);
        const { page, t } = app;
        await big(page).click();
        await state(page, 'pause');
        await page.waitForTimeout(3_000);
        const pause = (await big(page).boundingBox())!;
        await big(page).click();
        await state(page, 'paused');
        // A second tap where Pause was never starts the song again from the top.
        const under = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-from-top]'), [pause.x + 20, pause.y + pause.height / 2]);
        expect(under, 'From the top is not where Pause was').toBe(false);
        const shot = (name: string) => page.screenshot({ path: `${process.env.SHOTS_DIR || 'e2e/.results/shots'}/live-paused-${lang}-${name}-${test.info().project.name}.png` });
        await shot('100');
        await expect(big(page)).toContainText(t('Resume'));
        await fits(page);
        expect(await cutText(transport(page)), 'the bar').toEqual([]);
        await largeText(app);
        await shot('200');
        const words = await cutText(transport(page));
        expect(words.filter((w) => w.includes(t('Resume')) || w.includes(t('From the top'))), 'Resume and From the top at 200%').toEqual([]);
        // On the closed Duo on its side (under 300 px) the longest one has a hyphen instead.
        if ((await transport(page).boundingBox())!.width >= 300) expect(await brokenWords(big(page)), 'words broken at 200%').not.toContain(t('Resume'));
      });
    });
  }

  // Dec 27, a small phone at 200%: "EINZÄHLEN" sent Stop to a row of its own, 56 px higher.
  for (const lang of ['en', 'de'] as const) {
    test.describe(`Stop, in ${lang}`, () => {
      test.use({ lang });
      for (const [day, title, plays] of [['a gig', SEED.gigToday, 'going'], ['a rehearsal', WEEKLY, 'pause']] as const) {
        // Also at 100%: the closed Duo on its side, in German ("LÄUFT", "PAUSE").
        test(`@smoke Stop has one place at 100% and at 200%, ${day}: stopped, in the count-in, playing`, async ({ app }) => {
          test.slow();
          await openLiveOn(app, title);
          const { page } = app;
          await widerFont(page);
          const stop = async () => {
            const r = (await transport(page).locator('[data-main-room] + button').boundingBox())!;
            expect(r.y + r.height, 'on screen').toBeLessThanOrEqual(page.viewportSize()!.height + 0.5);
            return [r.x, r.y, r.width, r.height].map(Math.round);
          };
          for (const size of ['100%', '200%']) {
            if (size === '200%') await largeText(app);
            const stopped = await stop();
            await big(page).click();
            await state(page, 'going');
            expect(await stop(), `${size}, in the count-in`).toEqual(stopped);
            await page.waitForTimeout(4_000);
            await state(page, plays);
            expect(await stop(), `${size}, playing`).toEqual(stopped);
            if (size === '100%') {
              // A tap says "Hold to stop" in the button itself: nothing moves for it.
              await transport(page).locator('[data-main-room] + button').click();
              await expect(transport(page).locator('[data-told]')).toBeVisible();
              expect(await stop(), 'Hold to stop').toEqual(stopped);
            }
            // At 200% nothing follows, and `largeText` sizes every word again at each change: a hold there says little.
            if (size === '200%') return;
            await stopLive(app);
            // A tap right after a change is not taken.
            await page.waitForTimeout(700);
          }
        });
      }
    });
  }

  // Dec 28: the words went away under the finger that pressed them, the hold was lost with them and the song went on.
  for (const where of ['in the middle', 'where the words are past the button']) {
    test(`@smoke "Hold to stop", held at once ${where}: the song stops`, async ({ app }) => {
      test.slow();
      await openLiveOn(app, SEED.gigToday);
      const { page } = app;
      await big(page).click();
      await expectPlaying(app);
      const stop = transport(page).locator('[data-main-room] + button');
      await stop.click();
      const words = transport(page).locator('[data-told]');
      await expect(words).toBeVisible();
      const over = (await words.locator('..').boundingBox())!;
      const own = (await stop.boundingBox())!;
      await page.mouse.move(where === 'in the middle' ? own.x + own.width / 2 : over.x + 8, over.y + over.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(1_000);
      await page.mouse.up();
      await expectStopped(app);
    });
  }

  // Dec 28, a tablet: "MAI NTI ENS POU R ARR ÊTE R" in a column, and the bar 190 px tall.
  // (ALL_WORDS=1: every language and size.)
  for (const [lang, zoom] of (process.env.ALL_WORDS ? (['en', 'it', 'es', 'fr', 'de', 'pt'] as const).flatMap((l) => [1, 1.3, 2].map((z) => [l, z] as const)) : ([['es', 2], ['fr', 2], ['de', 2], ['fr', 1.3]] as const))) {
    test.describe(`"Hold to stop" in ${lang} at ${zoom * 100}%`, () => {
      test.use({ lang });
      test('@smoke whole words on two lines, in a bar as tall as it was', async ({ app }) => {
        test.slow();
        if (zoom > 1) await textZoom(app.page, zoom);
        await openLiveOn(app, WEEKLY);
        const { page } = app;
        await big(page).click();
        await state(page, 'pause');
        const bar = transport(page);
        test.skip((await bar.boundingBox())!.width < 440, 'a phone: Stop takes the room of the words');
        const places = () => bar.evaluate((b) => [b, ...b.querySelectorAll('button')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); }));
        const was = await places();
        await bar.locator('[data-main-room] + button').click();
        const words = bar.locator('[data-told]');
        await expect(words).toBeVisible();
        expect(await places(), 'nothing moves').toEqual(was);
        expect(await brokenWords(words), 'whole words').toEqual([]);
        if (process.env.PICS) await page.screenshot({ path: `${process.env.PICS}/f11-${test.info().project.name}-${lang}-${zoom * 100}.png` });
        const seen = await words.evaluate((el) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          const lines = new Set(Array.from(r.getClientRects()).map((b) => Math.round(b.top))).size;
          const [text, box, whole] = [r.getBoundingClientRect(), el.parentElement!.getBoundingClientRect(), el.closest('[data-v2-transport]')!.getBoundingClientRect()];
          return { lines, inBox: text.left >= box.left && text.right <= box.right && text.top >= box.top && text.bottom <= box.bottom, inBar: box.left >= whole.left - 0.5 && box.top >= whole.top - 0.5 };
        });
        expect(seen).toEqual({ lines: expect.any(Number), inBox: true, inBar: true });
        expect(seen.lines).toBeLessThanOrEqual(2);
        const cut = await bar.locator('[data-main-room] > [data-state] > [data-bar-words]').evaluateAll((els) => {
          const box = document.querySelector('[data-v2-transport] [data-told]')!.parentElement!.getBoundingClientRect();
          return els.filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().right > box.left).map((e) => e.textContent);
        });
        expect(cut, 'no word beside it is cut by it').toEqual([]);
      });
    });
  }

  // Dec 27: the timer, Pause timer, End and Mark took all the room, and the song was under the bar.
  for (const lang of ['en', 'de'] as const) {
    test.describe(`the words, in ${lang}`, () => {
      test.use({ lang });
      test('@smoke a rehearsal running, at 200%: the line sung is whole on the screen, From the top is tapped, Mark is a scroll away', async ({ app }) => {
        test.slow();
        const { page, t } = app;
        await page.addInitScript(() => localStorage.setItem('bw-song-view', 'lyrics'));
        await openLiveOn(app, WEEKLY);
        await app.button('Start rehearsal', { exact: true }).last().click();
        await largeText(app);
        /** What of the lit line can't be read: its first and last pixels are its own, nothing is over them. */
        const hidden = () =>
          page.locator('[data-line][data-follow-now]').filter({ visible: true }).last().evaluate((el) => {
            const r = el.getBoundingClientRect();
            return [r.top + 4, (r.top + r.bottom) / 2, r.bottom - 4].filter((y) => !el.contains(document.elementFromPoint(r.left + 20, y))).map((y) => Math.round(y));
          });
        await big(page).click();
        await state(page, 'going');
        await state(page, 'pause');
        await expect.poll(hidden, { message: 'the line sung, playing' }).toEqual([]);
        await page.waitForTimeout(700);
        await big(page).click();
        await state(page, 'paused');
        await expect.poll(hidden, { message: 'the line sung, paused' }).toEqual([]);
        await app.button('Mark', { exact: true, vars: { context: 'note' } }).last().click({ trial: true });
        await page.waitForTimeout(700);
        await transport(page).getByRole('button', { name: t('From the top'), exact: true }).click();
        await state(page, 'going');
      });
    });
  }

  test('@smoke a member reads Paused, also when Live is opened while the band is paused', async ({ app }) => {
    test.slow();
    await openLiveOn(app, WEEKLY);
    const { t } = app;
    await big(app.page).click();
    await state(app.page, 'pause');
    await app.page.waitForTimeout(3_000);
    await big(app.page).click();
    await state(app.page, 'paused');
    const lit = async (p: Page) => p.locator('[data-line][data-follow-now]').first().getAttribute('data-line');
    const at = await lit(app.page);
    const page = await member(app, WEEKLY);
    await state(page, 'following');
    await expect(big(page)).toContainText(t('Paused'));
    expect(await lit(page)).toBe(at);
    await expect(transport(page).getByRole('button', { name: t('From the top'), exact: true })).toHaveCount(0);
    await fits(page);
    await big(app.page).click();
    await expect(big(page)).not.toContainText(t('Paused'), { timeout: 5_000 });
    await page.close();
  });

  test('@smoke a gig keeps Stop, and Play from the top', async ({ app }) => {
    test.slow();
    await openLiveOn(app, SEED.gigToday);
    const { page, t } = app;
    await big(page).click();
    await expect(big(page)).toHaveAttribute('data-state', 'going');
    await page.waitForTimeout(8_000);
    await expect(big(page)).toHaveAttribute('data-state', 'going');
    await holdStop(app);
    await state(page, 'play');
    await expect(transport(page).getByRole('button', { name: t('From the top'), exact: true })).toHaveCount(0);
  });
});
