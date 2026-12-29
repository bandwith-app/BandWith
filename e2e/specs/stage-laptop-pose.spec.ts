import type { BrowserContext, Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED, fullScreenOf, intoLive } from '../support/flows';
import { openWith } from '../support/rehearsal';
import { stageName, backToSong, liveTransport, openSetlistView, PLAY } from '../support/live';

/**
 * Stage mode on the iPhone Duo in Laptop pose, with the device's real
 * status-bar inset. The duo-laptop profile has no safe area (a browser has
 * none), so the offline bar there is 42pt tall. On the device (simulator,
 * iOS 27.2: env(safe-area-inset-top) 82pt, the clock block; bottom 34pt) the
 * bar pads by that inset and ends at 124pt: the first row of the upright half
 * (now the song's name and what comes next) sat under it. These tests give the
 * page the device's insets through the variables the app reads first
 * (--safe-area-inset-*, theme.css), as Capacitor does on Android.
 *
 * And the count-in: 1 2 3 4 big beside the song's name on the Display, to read
 * from the floor, and in the bar on the Deck, with Stop. Nothing on the fold.
 */

/** What the iPhone Duo simulator reports in Laptop pose (11-24). */
const DEVICE_INSETS = { top: 82, bottom: 34 };

const stageDialog = (app: App) => app.page.getByRole('dialog', { name: stageName(app, SEED.gigToday) });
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
    // Slow, so the count stays up long enough to be measured.
    song.bpm = 40;
  });
  await openEvent(app, SEED.gigToday);
  await expect(
    eventDetail(app).getByText(app.t('Offline ready · updated {time}', { time: '§' }).split('§')[0], { exact: false }).first(),
  ).toBeAttached();
  await deviceInsets(app);
  if (opts.offline) await context.setOffline(true);
  await intoLive(app);
  await app.settle();
  await expect(stageDialog(app)).toBeAttached();
  await app.settle();
}

/** The count on the upright half, beside the song's name, and the one in the bar on the Deck. */
const upright = (app: App) => app.page.locator('.bw-fold-display [data-v2-title-row] [data-count-title]');
const inBar = (app: App) => app.page.locator('.bw-fold-deck').getByTestId('countin-number');

const box = async (el: Locator) => (await el.boundingBox())!;

test.describe('Stage mode in Laptop pose with the device’s status-bar inset', () => {
  test.use({ autoOpen: false });

  test('@laptop no signal: the upright half starts below the offline bar’s real bottom (the song, the setlist, full screen)', async ({ app, context }) => {
    test.slow();
    await openStage(app, context, { offline: true });
    const cached = app.t('You’re offline · showing saved info');
    const display = app.page.locator('.bw-fold-display');

    const bottom = await expectBarAbove(app, cached, 'the song');
    // The bar pads by the inset: taller than the profile's own 42pt.
    expect(bottom).toBeGreaterThan(DEVICE_INSETS.top + 30);
    const name = await box(display.locator('[data-v2-title]'));
    expect(name.y, 'the song’s name is below the bar').toBeGreaterThanOrEqual(bottom);
    await expect(display.locator('[data-v2-title]')).toContainText('Superstition');
    await app.check('laptop song offline, device inset');

    await openSetlistView(app);
    await expectBarAbove(app, cached, 'the setlist');
    await backToSong(app);

    await (await fullScreenOf(app)).click();
    await app.page.getByRole('dialog', { name: app.t('Options') }).getByRole('button', { name: app.t('Close'), exact: true }).click();
    await app.settle();
    await expectBarAbove(app, cached, 'the song, full screen');
    await app.check('laptop song offline, full screen, device inset');
    await context.setOffline(false);
  });

  test('@laptop with signal the upright half keeps its top: the song’s name starts at the clock block’s top, not below it', async ({ app, context }) => {
    await openStage(app, context, { offline: false });
    const display = app.page.locator('.bw-fold-display');
    const name = await box(display.locator('[data-v2-title]'));
    expect(name.y).toBeLessThan(DEVICE_INSETS.top / 2);
  });

  test('@laptop the count is whole on the Display, beside the song’s name, and leaves the Deck and its Stop free', async ({ app, context, duo }) => {
    test.slow();
    const fold = duo!.foldBand!;
    const clock = duo!.regions.status!;
    await openStage(app, context, { offline: false });
    const deck = app.page.locator('.bw-fold-deck');
    const songName = app.page.locator('.bw-fold-display [data-v2-title]');
    const before = await box(songName);
    await liveTransport(app.page).getByRole('button', { name: app.t(PLAY) }).click();
    await expect(upright(app)).toHaveText(/^\d$/, { timeout: 8_000 });
    await expect(inBar(app)).toHaveText(/^\d$/);
    // Nothing opens over the song, and its name stays where it was.
    await expect(app.page.locator('.bw-countin')).toHaveCount(0);
    const title = await box(songName);
    expect(title.y, 'the song’s name doesn’t move').toBeCloseTo(before.y, 0);

    const num = await box(upright(app));
    expect(num.y, 'the number is on screen').toBeGreaterThanOrEqual(0);
    expect(num.y + num.height, 'the number ends above the fold').toBeLessThanOrEqual(fold.top);
    // Clear of the clock block in the Display's corner: beside it, or below it.
    expect(num.x + num.width <= clock.x || num.y >= clock.y + clock.h, 'the number is clear of the clock').toBe(true);
    expect(title.x + title.width, 'and of the song’s name').toBeLessThanOrEqual(num.x);
    // Big enough to read from the floor.
    expect(await upright(app).evaluate((n) => parseFloat(getComputedStyle(n).fontSize))).toBeGreaterThanOrEqual(64);

    // One Stop, a real tap: the Deck's, below the fold.
    const tappable = (b: Element) => {
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    };
    const deckStop = deck.getByRole('button', { name: app.t('Stop the count-in'), exact: true });
    const stop = await box(deckStop);
    expect(stop.y, 'the Deck’s Stop is below the fold').toBeGreaterThanOrEqual(fold.bottom);
    expect(stop.height).toBeGreaterThanOrEqual(44);
    expect(stop.y + stop.height, 'and above the screen’s bottom inset').toBeLessThanOrEqual(app.page.viewportSize()!.height - DEVICE_INSETS.bottom + 1);
    expect(await deckStop.evaluate(tappable), 'nothing covers the Deck’s Stop').toBe(true);
    await deckStop.click();
    await expect(upright(app)).toHaveCount(0);
    await expect(inBar(app)).toHaveCount(0);
    await app.check('laptop count-in stopped');
  });

  test('@laptop no signal: the count is below the offline bar and still above the fold', async ({ app, context, duo }) => {
    test.slow();
    const fold = duo!.foldBand!;
    await openStage(app, context, { offline: true });
    const cached = app.t('You’re offline · showing saved info');
    await liveTransport(app.page).getByRole('button', { name: app.t(PLAY) }).click();
    await expect(upright(app)).toHaveText(/^\d$/, { timeout: 8_000 });
    const offline = await box(bar(app, cached).first());
    const num = await box(upright(app));
    const title = await box(app.page.locator('.bw-fold-display [data-v2-title]'));
    expect(title.y, 'the song’s name is below the bar').toBeGreaterThanOrEqual(offline.y + offline.height);
    expect(num.y, 'the number is below the bar').toBeGreaterThanOrEqual(offline.y + offline.height);
    expect(num.y + num.height, 'the number ends above the fold').toBeLessThanOrEqual(fold.top);
    await liveTransport(app.page).getByRole('button', { name: app.t('Stop the count-in'), exact: true }).click();
    await expect(upright(app)).toHaveCount(0);
    await context.setOffline(false);
  });
});

// Seen in the guide's picture of 2.1: the chorus's F G C over the fold, and their words under it.
test.describe('Live in Laptop pose, a line at the fold', () => {
  test.use({ autoOpen: false });

  /** As drawn right now: chords whose words can't be read under them (the line being played aside), and whether that line is hidden. */
  const atFold = (app: App) =>
    app.page.evaluate(() => {
      const display = document.querySelector('.bw-fold-display')!;
      const bottom = display.getBoundingClientRect().bottom;
      const w = window as unknown as { __fold: () => { alone: string[]; playedHidden: boolean } };
      w.__fold = () => {
        const end = bottom - (display.hasAttribute('data-half-line') ? parseFloat(getComputedStyle(display).getPropertyValue('--half-line')) : 0);
        const played = '[data-follow-now], [data-follow-row]';
        const alone = [...display.querySelectorAll('[data-line] [data-chord]')].filter((c) => {
          const chord = c.querySelector('.bw-chord')?.getBoundingClientRect();
          const words = c.querySelector('.bw-chord-word')?.getBoundingClientRect();
          return !!chord && !!words && !c.closest('[data-line]')!.matches(played) && chord.top + 2 < end && words.bottom - words.height * 0.2 > end + 1;
        });
        const lit = [...display.querySelectorAll('[data-line]')].filter((l) => l.matches(played)).map((l) => l.getBoundingClientRect());
        return { alone: alone.map((c) => c.textContent ?? ''), playedHidden: end < bottom && lit.some((r) => r.bottom > end + 1 && r.top < bottom) };
      };
      return w.__fold();
    });

  async function openChords(app: App) {
    await openWith(app, (db) => {
      const parts = ['Verse 1', 'Chorus', 'Verse 2', 'Outro'];
      const lines = '[C]Walking down to Canal [F]Street with the band\n[G]The train is running [C]late and the lights are low and [Am]nobody on the platform [F]wants to go home\n[F]Hold on [G]tight\n[F]Hold on, the [C]night';
      const song = db.songs.find((s) => s.title === 'Superstition')!;
      const bars = ['C', 'F', 'G', 'C'].map((c) => ({ chords: [c] }));
      Object.assign(song, { bpm: 200, time_signature: '4/4', line_timing: null, lyrics: parts.map((p) => `# ${p}\n${lines}`).join('\n'), chord_chart: { v: 1, source: 'ireal', title: 'Superstition', time: '4/4', sections: parts.map((label) => ({ label, bars })) } });
    });
    await app.page.evaluate(() => localStorage.setItem('bw-song-view', 'chords'));
    await openEvent(app, SEED.gigToday);
    await intoLive(app);
    const display = app.page.locator('.bw-fold-display');
    await expect(display.locator('[data-line] [data-chord]').first()).toBeVisible();
    await app.settle();
    return display;
  }

  test('@laptop its chords are never over the fold without their words, and a finger there still moves the song', async ({ app }) => {
    const display = await openChords(app);
    const bottom = await display.evaluate((el) => el.getBoundingClientRect().bottom);
    let waited = 0;
    for (let y = 0; y <= 300; y += 20) {
      await display.evaluate((el, top) => el.scrollTo({ top }), y);
      await expect.poll(async () => (await atFold(app)).alone, { message: `scrolled ${y}px`, timeout: 2_000 }).toEqual([]);
      if (!(await display.evaluate((el) => el.hasAttribute('data-half-line')))) continue;
      waited += 1;
      expect(await app.page.evaluate((at) => !!document.elementFromPoint(100, at)?.closest('.bw-fold-display'), bottom - 2)).toBe(true);
    }
    expect(waited, 'some lines did wait').toBeGreaterThan(0);
    await app.check('laptop song with its chords, scrolled');
  });

  test('@laptop while the song goes by itself too, and the line being played is always there', async ({ app }) => {
    test.slow();
    const display = await openChords(app);
    await atFold(app);
    await liveTransport(app.page).getByRole('button', { name: app.t(PLAY) }).click();
    await app.page.evaluate(() => {
      const w = window as unknown as { __fold: () => { alone: string[]; playedHidden: boolean }; __bad: string[] };
      w.__bad = [];
      const look = () => {
        const s = w.__fold();
        if (s.alone.length || s.playedHidden) w.__bad.push(JSON.stringify(s));
        requestAnimationFrame(look);
      };
      look();
    });
    await expect(display.locator('[data-line="1:3"][data-follow-now]')).toBeVisible({ timeout: 30_000 });
    expect(await app.page.evaluate(() => (window as unknown as { __bad: string[] }).__bad)).toEqual([]);
    await app.check('laptop song with its chords, playing');
  });
});
