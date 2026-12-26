import type { BrowserContext, Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED, fullScreenOf } from '../support/flows';
import { openWith } from '../support/rehearsal';

/**
 * Stage mode on the iPhone Duo in Laptop pose, with the device's real
 * status-bar inset. The duo-laptop profile has no safe area (a browser has
 * none), so the offline bar there is 42pt tall. On the device (simulator,
 * iOS 27.2: env(safe-area-inset-top) 82pt, the clock block; bottom 34pt) the
 * bar pads by that inset and ends at 124pt: the floor wedge's first rows
 * ("Rooftop Session", the timer, "1 / 10") sat under it. These tests give the
 * page the device's insets through the variables the app reads first
 * (--safe-area-inset-*, theme.css), as Capacitor does on Android.
 *
 * And the count-in: its ring and number were centred on the whole screen,
 * across the fold. In Laptop pose the countdown is whole on the Display and
 * Stop is on the Deck.
 */

/** What the iPhone Duo simulator reports in Laptop pose (11-24). */
const DEVICE_INSETS = { top: 82, bottom: 34 };

const stageDialog = (app: App) => app.page.getByRole('dialog', { name: app.t('Live: {title}', { title: SEED.gigToday }) });
const bar = (app: App, text: string) => app.page.getByRole('status').filter({ hasText: text });

async function deviceInsets(app: App) {
  await app.page.evaluate((i) => {
    const root = document.documentElement;
    root.style.setProperty('--safe-area-inset-top', `${i.top}px`);
    root.style.setProperty('--safe-area-inset-bottom', `${i.bottom}px`);
  }, DEVICE_INSETS);
  await app.settle();
}

/**
 * The bar is what is on screen in its strip (nothing covers it), and no text
 * of the screen below sits under it (as stage-offline-bar.spec.ts).
 */
async function expectBarAbove(app: App, text: string, where: string) {
  const el = bar(app, text).first();
  await expect(el, `${where}: the bar says "${text}"`).toBeVisible();
  await app.settle();
  const seen = await el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const y = r.top + r.height - Math.min(16, r.height / 2);
    const covered = [0.1, 0.3, 0.5, 0.7]
      .map((f) => document.elementFromPoint(r.left + r.width * f, y))
      .filter((top) => !node.contains(top))
      .map((top) => (top ? `${top.tagName.toLowerCase()}.${String((top as HTMLElement).className).slice(0, 50)}` : 'nothing'));
    const under: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const words = (n.textContent || '').trim();
      const parent = n.parentElement;
      if (!words || !parent || node.contains(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const b of Array.from(range.getClientRects())) {
        const left = Math.max(b.left, r.left);
        const right = Math.min(b.right, r.right);
        const top = Math.max(b.top, r.top);
        const bottom = Math.min(b.bottom, r.bottom);
        if (right - left < 2 || bottom - top < 4) continue;
        const below = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2).filter((e) => !node.contains(e))[0];
        if (below && (below === parent || parent.contains(below))) {
          under.push(words.slice(0, 40));
          break;
        }
      }
    }
    return { covered, under, bottom: r.bottom };
  });
  expect(seen.covered, `${where}: nothing covers the offline bar`).toEqual([]);
  expect(seen.under, `${where}: nothing of the screen sits under the offline bar`).toEqual([]);
  return seen.bottom;
}

async function openStage(app: App, context: BrowserContext, opts: { offline: boolean }) {
  await openWith(app, (db) => {
    const song = db.songs.find((s) => s.title === 'Superstition')!;
    song.lyrics = '[Verse]\n[Ebm]Neon on the corner, [Ab7]shoes across the floor';
    // Slow, so the countdown stays up long enough to be measured.
    song.bpm = 40;
  });
  await openEvent(app, SEED.gigToday);
  await expect(
    eventDetail(app).getByText(app.t('Offline ready · updated {time}', { time: '§' }).split('§')[0], { exact: false }).first(),
  ).toBeAttached();
  await deviceInsets(app);
  if (opts.offline) await context.setOffline(true);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
  await expect(stageDialog(app)).toBeAttached();
  await app.settle();
}

const box = async (el: Locator) => (await el.boundingBox())!;

test.describe('Stage mode in Laptop pose with the device’s status-bar inset', () => {
  test.use({ autoOpen: false });

  test('@laptop no signal: the floor wedge starts below the offline bar’s real bottom (the song, a song’s words, Song only)', async ({ app, context }) => {
    test.slow();
    await openStage(app, context, { offline: true });
    const cached = app.t('You’re offline · showing what’s saved on this device');
    const display = app.page.getByRole('region', { name: app.t('Now playing') });

    const bottom = await expectBarAbove(app, cached, 'the wedge');
    // The bar pads by the inset: taller than the profile's own 42pt.
    expect(bottom).toBeGreaterThan(DEVICE_INSETS.top + 30);
    const firstRow = await box(display.getByText(SEED.gigToday, { exact: false }).first());
    expect(firstRow.y, 'the gig’s name is below the bar').toBeGreaterThanOrEqual(bottom);
    const counter = await box(display.getByText(/^1\s*\/\s*\d+$/).first());
    expect(counter.y, 'the song counter is below the bar').toBeGreaterThanOrEqual(bottom);
    await app.check('laptop wedge offline, device inset');

    await app.page.getByRole('region', { name: app.t('Song controls') }).getByRole('button', { name: app.t('Lyrics'), exact: true }).click();
    await app.settle();
    await expectBarAbove(app, cached, 'the wedge, a song’s words');

    await (await fullScreenOf(app)).click();
    await app.settle();
    await expectBarAbove(app, cached, 'the wedge, Song only');
    await app.check('laptop wedge offline, Song only, device inset');
    await context.setOffline(false);
  });

  test('@laptop with signal the wedge keeps its top: the first row starts at the clock block’s top, not below it', async ({ app, context }) => {
    await openStage(app, context, { offline: false });
    const display = app.page.getByRole('region', { name: app.t('Now playing') });
    const firstRow = await box(display.getByText(SEED.gigToday, { exact: false }).first());
    expect(firstRow.y).toBeLessThan(DEVICE_INSETS.top / 2);
  });

  test('@laptop the count-in strip sits whole on the Display, the song under it, and leaves the Deck and its Stop free', async ({ app, context, duo }) => {
    test.slow();
    const fold = duo!.foldBand!;
    const clock = duo!.regions.status!;
    await openStage(app, context, { offline: false });
    const deck = app.page.getByRole('region', { name: app.t('Song controls') });
    await deck.getByRole('button', { name: app.t('Count in the band'), exact: true }).click();
    const countdown = app.page.getByRole('dialog', { name: app.t('Count-in · {title}', { title: 'Superstition' }) });
    await expect(countdown).toBeVisible();
    const number = countdown.getByTestId('countin-number');
    await expect(number).toHaveText(/^\d$/, { timeout: 8_000 });

    const strip = await box(countdown);
    const num = await box(number);
    const title = await box(countdown.getByText('Superstition', { exact: true }));

    // On the Display, whole: nothing on the fold, nothing above the screen's edge.
    expect(strip.y + strip.height, 'the strip ends above the fold').toBeLessThanOrEqual(fold.top);
    for (const [what, b] of [['the number', num], ['the song’s name', title]] as const) {
      expect(b.y, `${what} is on screen`).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height, `${what} is inside the strip`).toBeLessThanOrEqual(strip.y + strip.height + 1);
      // Clear of the clock block in the Display's corner: beside it, or below it.
      expect(b.x + b.width <= clock.x || b.y >= clock.y + clock.h, `${what} is clear of the clock`).toBe(true);
    }
    // Big enough to read from the floor.
    expect(await number.evaluate((n) => parseFloat(getComputedStyle(n).fontSize))).toBeGreaterThanOrEqual(64);

    // One Stop, a real tap: the Deck's, below the fold.
    const tappable = (b: Element) => {
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    };
    await expect(countdown.getByRole('button')).toHaveCount(0);
    const deckStop = deck.getByRole('button', { name: app.t('Stop the count-in'), exact: true });
    const stop = await box(deckStop);
    expect(stop.y, 'the Deck’s Stop is below the fold').toBeGreaterThanOrEqual(fold.bottom);
    expect(stop.height).toBeGreaterThanOrEqual(44);
    const rail = await box(app.page.locator('.bw-duo-rail').filter({ visible: true }).first());
    expect(stop.y + stop.height, 'and above the rail').toBeLessThanOrEqual(rail.y);
    expect(await deckStop.evaluate(tappable), 'nothing covers the Deck’s Stop').toBe(true);
    await deckStop.click();
    await expect(countdown).toHaveCount(0);
    await app.check('laptop count-in stopped');
  });

  test('@laptop no signal: the count-in starts below the offline bar and still ends above the fold', async ({ app, context, duo }) => {
    test.slow();
    const fold = duo!.foldBand!;
    await openStage(app, context, { offline: true });
    const cached = app.t('You’re offline · showing what’s saved on this device');
    await app.page.getByRole('region', { name: app.t('Song controls') }).getByRole('button', { name: app.t('Count in the band'), exact: true }).click();
    const countdown = app.page.getByRole('dialog', { name: app.t('Count-in · {title}', { title: 'Superstition' }) });
    const number = countdown.getByTestId('countin-number');
    await expect(number).toHaveText(/^\d$/, { timeout: 8_000 });
    const offline = await box(bar(app, cached).first());
    const strip = await box(countdown);
    const num = await box(number);
    const title = await box(countdown.getByText('Superstition', { exact: true }));
    expect(title.y, 'the song’s name is below the bar').toBeGreaterThanOrEqual(offline.y + offline.height);
    expect(num.y, 'the number is below the bar').toBeGreaterThanOrEqual(offline.y + offline.height);
    expect(strip.y + strip.height, 'the strip ends above the fold').toBeLessThanOrEqual(fold.top);
    await app.page.getByRole('region', { name: app.t('Song controls') }).getByRole('button', { name: app.t('Stop the count-in'), exact: true }).click();
    await expect(countdown).toHaveCount(0);
    await context.setOffline(false);
  });
});
