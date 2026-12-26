import type { Page } from '@playwright/test';
import { test, expect, closeUrgentPopup, type App } from '../fixtures';
import { openEvent, SEED, fullScreenOf } from '../support/flows';
import { isLaptop, liveDialog, openWithFocusSongs, WEEKLY } from '../support/live';
import { pressItself, tabScreenUp, type TabName } from '../support/tabs';
import { settle } from '../support/settle';

/**
 * Live's count-in is a strip on top, in gigs and rehearsals (owner 12-22: "not only in Practice"):
 * the song stays readable under it from the first count, its first line lit, on the leader's phone
 * and on every follower's; the transport stays free; at GO the strip leaves and the song stays put.
 * LIVE_SHOTS=<folder>: a picture of each moment.
 */

const DB = 'bw-demo-db-v7';
const LYRICS = [
  '# Verse 1',
  '[C]Walking down to Canal [F]Street',
  '[G]The train is running [C]late',
  '[C]Lights across the [F]river',
  '[G]Somebody holds the [C]gate',
  '# Chorus',
  '[F]Hold on [G]tight',
  '[F]Hold on, the [C]night',
  '[F]Nobody leaves [G]early',
  '[F]Turn it up and let it [C]ride',
  '# Verse 2',
  '[C]Taxi horns and summer [F]heat',
  '[G]Night is almost [C]gone',
  '[C]Singing on the [F]train',
  '[G]Calling someone [C]home',
].join('\n');
const FIRST = 'Walking down to Canal';

/** Superstition with words and a slow tempo, or with nothing to read. */
async function seed(app: App, { v2, words = true, bpm = 60, song = {} }: { v2: boolean; words?: boolean; bpm?: number; song?: Record<string, unknown> }) {
  await app.page.evaluate(
    ({ k, v2, lyrics, bpm, song }) => {
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      const s = db.songs.find((x: { title: string }) => x.title === 'Superstition');
      Object.assign(s, { bpm, time_signature: '4/4', count_in_bars: 1, pickup_beats: 0, chord_chart: null, lyrics, line_timing: null, backing_track: false, chart_url: null, ...song });
      const gig = db.events.find((x: { title: string }) => x.title === 'Rooftop Session');
      if (gig) Object.assign(gig, { venue_name: 'Brooklyn Bowl', venue_address: '61 Wythe Ave', venue_city: 'Brooklyn, NY' });
      localStorage.setItem(k, JSON.stringify(db));
      localStorage.setItem('bw-song-view', 'chords');
      localStorage.setItem('bw-live-v2', v2 ? 'on' : 'off');
    },
    { k: DB, v2, lyrics: words ? LYRICS : null, bpm, song },
  );
  await app.open();
}

async function openLive(app: App, kind: 'gig' | 'rehearsal') {
  await openEvent(app, kind === 'gig' ? SEED.gigToday : WEEKLY);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
}

/** A second phone of the band in the same browser (the demo's live channel is a BroadcastChannel), as a member. */
async function memberPhone(app: App): Promise<App> {
  await app.page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k) || '{}');
    for (const m of d.band_members || []) if (m.user_id === '10000001-0000-4000-8000-000000000001') m.role = 'member';
    localStorage.setItem(k, JSON.stringify(d));
  }, DB);
  const page = await app.page.context().newPage();
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }), closeUrgentPopup);
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Close tour'), exact: true }), (b) => b.click());
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await settle(page);
  return {
    ...app,
    page,
    settle: () => settle(page),
    tab: async (name: TabName) => {
      await pressItself(page.getByRole('button', { name: app.t(name), exact: true }).first());
      await tabScreenUp(page, app.t, name);
      await settle(page);
    },
    button: (source: string, opts: { exact?: boolean } = {}) =>
      page.getByRole('button', { name: app.t(source), exact: opts.exact ?? false }).filter({ visible: true }),
  } as unknown as App;
}

const strip = (page: Page, app: App) => page.getByRole('dialog', { name: app.t('Count-in · {title}', { title: 'Superstition' }) });
const number = (page: Page) => page.getByTestId('countin-number');

/** Play (new Live) or Count in (the floor wedge's is the last one). */
const play = (app: App, v2: boolean) =>
  app.page
    .getByRole('button', { name: app.t(v2 ? 'Play: count in the band, then the song starts' : 'Count in the band'), exact: true })
    .filter({ visible: true })
    .last()
    .click();

const shot = async (page: Page, name: string) => {
  if (process.env.LIVE_SHOTS) await page.screenshot({ path: `${process.env.LIVE_SHOTS}/${test.info().project.name}-${name}.png` });
};

/** What is on screen while the band is counted in. */
const look = (page: Page) =>
  page.evaluate((first) => {
    const top = (el: Element) => {
      const r = el.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
      return !!at && (el.contains(at) || at.contains(el));
    };
    const s = document.querySelector<HTMLElement>('.bw-countin')!;
    const box = s.getBoundingClientRect();
    const num = s.querySelector<HTMLElement>('[data-testid="countin-number"]')!;
    const line = Array.from(document.querySelectorAll<HTMLElement>('[data-line]')).filter((l) => l.textContent?.includes(first) && top(l))[0];
    const r = line?.getBoundingClientRect();
    // Under the strip, or beside it (a phone on its side: it lies over the title's column).
    const clear = (q: DOMRect) => q.top >= box.bottom || q.left >= box.right || q.right <= box.left;
    const under = Array.from(document.querySelectorAll<HTMLElement>('[data-line]')).filter((l) => {
      const q = l.getBoundingClientRect();
      return l.textContent?.trim() && clear(q) && q.bottom <= innerHeight && top(l);
    }).length;
    // Half a row showing under the strip's foot: a button or words that cross it.
    const half = Array.from(document.querySelectorAll<HTMLElement>('[data-bw-stage] *, .bw-song-only *, .bw-fold-split *'))
      .filter((e) => {
        const q = e.getBoundingClientRect();
        if (!q.width || !q.height || q.right <= box.left + 1 || q.left >= box.right - 1 || q.top >= box.bottom - 2 || q.bottom <= box.bottom + 2) return false;
        if (getComputedStyle(e).visibility === 'hidden' || !(e.matches('button') || Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim()))) return false;
        if (q.height >= 120) return false;
        // The part under the strip is really seen (not behind the Duo's fold layout).
        const seen = document.elementFromPoint((Math.max(q.left, box.left) + Math.min(q.right, box.right)) / 2, (box.bottom + q.bottom) / 2);
        return !!seen && (e.contains(seen) || seen.contains(e));
      })
      .map((e) => `${e.tagName} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 24)}"`);
    // Hidden with a cut row though it was whole under the strip (the panel above the song on an iPad).
    const lost = Array.from(document.querySelectorAll<HTMLElement>('[data-count-cut] *'))
      .filter((e) => !e.closest('button, [data-v2-now-next]') && e.matches('button, p, [role="img"]') && e.getClientRects().length && e.getBoundingClientRect().top >= box.bottom)
      .map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 24));
    const stops = Array.from(document.querySelectorAll<HTMLElement>('[data-count-stop], .bw-countin-button')).filter((b) => b.tagName === 'BUTTON' && b.getClientRects().length && top(b)).length;
    const panel = Array.from(document.querySelectorAll<HTMLElement>('[data-v2-now-next]')).find((e) => e.getClientRects().length)?.textContent ?? '';
    // The chord panel clear of the strip (beside it, or whole under it) is really shown.
    const panelGone = Array.from(document.querySelectorAll<HTMLElement>('[data-v2-now-next]')).some((e) => {
      const q = e.getBoundingClientRect();
      return q.width > 0 && (q.top >= box.bottom || q.right <= box.left + 1 || q.left >= box.right - 1) && getComputedStyle(e).visibility === 'hidden';
    });
    const bar = Array.from(document.querySelectorAll<HTMLElement>('[data-v2-transport] button, .bw-regia-dock button')).filter((b) => b.getClientRects().length);
    return {
      strip: { top: box.top, bottom: box.bottom, left: box.left, right: box.right, h: box.height },
      screen: { w: innerWidth, h: innerHeight },
      font: parseFloat(getComputedStyle(num).fontSize),
      numWhole: num.getBoundingClientRect().bottom <= box.bottom + 1 && num.getBoundingClientRect().top >= box.top - 1,
      line: r ? { top: r.top, bottom: r.bottom, clear: clear(r), lit: line.matches('[data-follow-now], [data-count-first]') } : null,
      under,
      half,
      lost,
      stops,
      panel,
      panelGone,
      transportFree: bar.every(top),
    };
  }, FIRST);

async function expectReadable(page: Page, app: App, where: string) {
  await expect(strip(page, app)).toBeVisible({ timeout: 6_000 });
  await expect(number(page)).toHaveText(/^\d$/, { timeout: 6_000 });
  const s = await look(page);
  expect(s.line, `${where}: the first line is on screen, nothing over it`).not.toBeNull();
  expect(s.line!.clear, `${where}: the first line is clear of the strip`).toBe(true);
  expect(s.line!.lit, `${where}: the first line is lit`).toBe(true);
  expect(s.under, `${where}: lines readable under the strip`).toBeGreaterThanOrEqual(2);
  expect(s.font, `${where}: the number is twice Practice's (32 px) or more`).toBeGreaterThanOrEqual(64);
  expect(s.numWhole, `${where}: the number is whole`).toBe(true);
  expect(s.transportFree, `${where}: the transport is free`).toBe(true);
  expect(s.half, `${where}: nothing shows cut in half under the strip`).toEqual([]);
  expect(s.lost, `${where}: rows whole under the strip stay`).toEqual([]);
  // One button only: the transport's Stop for the leader, Hide for the others.
  expect(s.stops, `${where}: one Stop (or Hide)`).toBe(1);
  // Nothing sounds yet: the chord panel (iPad, Duo) names the first chord, with no beats.
  expect(s.panelGone, `${where}: the chord panel shows`).toBe(false);
  if (s.panel) {
    expect(s.panel.toLowerCase(), where).toContain(app.t('First chord').toLowerCase());
    expect(s.panel, where).not.toMatch(/\b0\b/);
  }
  return s;
}

/** Where the first line stands now. */
const firstTop = async (page: Page) => (await page.locator('[data-line]').filter({ hasText: FIRST, visible: true }).last().boundingBox())!.y;

/** The first line's place in every frame, from the count (before GO) until well after the strip is gone. */
const watchGo = (page: Page) =>
  page.evaluate(
    (first) =>
      new Promise<{ ys: number[]; gone: boolean }>((done) => {
        const ys: number[] = [];
        let goAt = 0;
        const read = () => {
          const s = document.querySelector('.bw-countin');
          const now = performance.now();
          if (!goAt && s?.getAttribute('data-stage') === 'go') goAt = now;
          if (goAt || s) {
            const l = Array.from(document.querySelectorAll<HTMLElement>('[data-line]')).filter((x) => x.textContent?.includes(first) && x.getClientRects().length).pop();
            if (l) ys.push(Math.round(l.getBoundingClientRect().top * 10) / 10);
          }
          if (goAt && now - goAt > 1500) return done({ ys, gone: !document.querySelector('.bw-countin') });
          requestAnimationFrame(read);
        };
        read();
      }),
    FIRST,
  );

for (const kind of ['gig', 'rehearsal'] as const) {
  test(`@smoke ${kind}: the count is a strip on top, the song readable and lit under it, on the leader's phone and a member's; nothing jumps at GO`, async ({ app }) => {
    test.slow();
    if (kind === 'rehearsal') await openWithFocusSongs(app);
    await seed(app, { v2: true });
    await openLive(app, kind);
    if (kind === 'rehearsal') {
      // The third focus song.
      for (let i = 0; i < 2; i++) await app.page.getByRole('button', { name: app.t('Next song'), exact: true }).filter({ visible: true }).last().click();
      await app.settle();
    }
    const other = await memberPhone(app);
    await openLive(other, kind);
    // The member is looking at the setlist (phones: opened from the strip).
    const toList = other.page.locator('[data-v2-strip] button').filter({ visible: true }).first();
    if (await toList.count()) {
      await toList.click();
      await settle(other.page);
    }
    await app.page.bringToFront();
    const before = await firstTop(app.page);
    await play(app, true);
    await expectReadable(app.page, app, 'leader');
    // 2.0: nothing that starts moves what is being read.
    expect(Math.abs((await firstTop(app.page)) - before), 'the first line is where it was before Play').toBeLessThanOrEqual(1);
    await shot(app.page, `${kind}-leader`);
    await expectReadable(other.page, app, 'member');
    await expect(strip(app.page, app).getByRole('button')).toHaveCount(0);
    await expect(strip(other.page, app).getByRole('button', { name: app.t('Hide on this device'), exact: true })).toBeVisible();
    await shot(other.page, `${kind}-member`);
    const { ys, gone } = await watchGo(app.page);
    expect(gone).toBe(true);
    expect(ys.length).toBeGreaterThan(2);
    // The follow scroll may settle the line a third of the way down later; at 60 BPM not in this first bar.
    expect(Math.max(...ys) - Math.min(...ys), `the first line moved: ${[...new Set(ys)].join(', ')}`).toBeLessThanOrEqual(1);
    await shot(app.page, `${kind}-leader-after`);
    await other.page.close();
  });
}

test("a member reading the song: the leader's count moves nothing", async ({ app }) => {
  test.setTimeout(120_000);
  await openWithFocusSongs(app);
  await seed(app, { v2: true });
  await openLive(app, 'rehearsal');
  // The third focus song.
  for (let i = 0; i < 2; i++) await app.page.getByRole('button', { name: app.t('Next song'), exact: true }).filter({ visible: true }).last().click();
  await app.settle();
  const other = await memberPhone(app);
  await openLive(other, 'rehearsal');
  await expect(other.page.locator('[data-line]').filter({ hasText: FIRST, visible: true }).last()).toBeVisible();
  const before = await firstTop(other.page);
  await app.page.bringToFront();
  await play(app, true);
  await expect(number(other.page)).toHaveText(/^\d$/, { timeout: 8_000 });
  expect(Math.abs((await firstTop(other.page)) - before)).toBeLessThanOrEqual(1);
});

test('@smoke a song with nothing to read: the count is big, the transport still free', async ({ app }) => {
  await seed(app, { v2: true, words: false });
  await openLive(app, 'gig');
  await play(app, true);
  await expect(number(app.page)).toHaveText(/^\d$/, { timeout: 8_000 });
  const s = await app.page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.bw-countin')!;
    const next = Array.from(document.querySelectorAll<HTMLElement>('button')).filter((b) => b.getClientRects().length && b.closest('[data-bw-stage], .bw-fold-split'));
    return { roomy: el.hasAttribute('data-roomy'), bottom: el.getBoundingClientRect().bottom, font: parseFloat(getComputedStyle(el.querySelector('[data-testid="countin-number"]')!).fontSize), lowest: Math.max(...next.map((b) => b.getBoundingClientRect().top)) };
  });
  expect(s.roomy).toBe(true);
  expect(s.font).toBeGreaterThanOrEqual(120);
  expect(s.bottom, 'the last row of buttons is free').toBeLessThanOrEqual(s.lowest);
  await shot(app.page, 'no-words');
});

test('@smoke Live as it was before (one Count in button): the same strip over the song, or on the floor wedge', async ({ app, duo }) => {
  await seed(app, { v2: false });
  await openLive(app, 'gig');
  await play(app, false);
  if (isLaptop()) {
    await expect(number(app.page)).toHaveText(/^\d$/, { timeout: 8_000 });
    const fold = duo!.foldBand!;
    const box = (await strip(app.page, app).boundingBox())!;
    expect(box.y + box.height, 'the count ends above the fold').toBeLessThanOrEqual(fold.top);
    const line = (await app.page.locator('[data-line]').filter({ hasText: FIRST, visible: true }).last().boundingBox())!;
    expect(line.y, 'the first line is under the strip').toBeGreaterThanOrEqual(box.y + box.height);
    expect(line.y + line.height, 'and above the fold').toBeLessThanOrEqual(fold.top);
    const stop = app.page.getByRole('button', { name: app.t('Stop the count-in'), exact: true }).filter({ visible: true });
    // The Deck's (Stage mode's own is behind the wedge); none in the strip.
    await stop.last().click({ trial: true });
    await expect(strip(app.page, app).getByRole('button')).toHaveCount(0);
  } else await expectReadable(app.page, app, 'leader');
  await shot(app.page, 'before-leader');
});

test('a member with a sheet open still sees the count', async ({ app }) => {
  test.setTimeout(120_000);
  await seed(app, { v2: true });
  await openLive(app, 'gig');
  const other = await memberPhone(app);
  await openLive(other, 'gig');
  await other.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).last().click();
  await settle(other.page);
  await app.page.bringToFront();
  await play(app, true);
  await expect(number(other.page)).toHaveText(/^\d$/, { timeout: 8_000 });
  const seen = await number(other.page).evaluate((n) => {
    const r = n.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!at?.closest('.bw-countin');
  });
  expect(seen, 'the number is over the sheet').toBe(true);
  await other.page.close();
});

test('@smoke Song only and full screen: the strip lies over the song’s own column', async ({ app }) => {
  test.skip(isLaptop(), 'the floor wedge has its own Song only');
  await seed(app, { v2: false });
  await openLive(app, 'gig');
  await liveDialog(app, SEED.gigToday).getByRole('tablist', { name: app.t('Setlist') }).getByRole('tab').nth(1).click();
  await (await fullScreenOf(app)).click();
  await expect(app.page.locator('.bw-song-only')).toBeVisible();
  await play(app, false);
  const s = await expectReadable(app.page, app, 'Song only');
  const col = (await app.page.locator('.bw-song-only > div').boundingBox())!;
  expect(Math.abs(s.strip.left - col.x)).toBeLessThanOrEqual(1);
  await shot(app.page, 'song-only');
});

/**
 * The strip through a whole count: its height, anything cut inside it, the words it showed. Read in
 * every frame and at every change: on a slow machine a beat can pass with no frame drawn.
 */
const watchCount = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ heights: number[]; cut: string[]; first: boolean; numbers: string[] }>((done) => {
        const heights = new Set<number>();
        const cut = new Set<string>();
        const numbers: string[] = [];
        let first = false;
        let over = false;
        const read = () => {
          const s = document.querySelector<HTMLElement>('.bw-countin');
          if (over || (!s && !heights.size)) return;
          if (!s) {
            over = true;
            changes.disconnect();
            return done({ heights: [...heights], cut: [...cut], first, numbers });
          }
          const box = s.getBoundingClientRect();
          heights.add(Math.round(box.height));
          const button = s.querySelector('.bw-countin-button')?.getBoundingClientRect().left ?? box.right;
          for (const el of s.querySelectorAll<HTMLElement>('[data-testid="countin-number"], .bw-countin-words > *, .bw-countin-first > *, .bw-countin-button')) {
            if (!el.getClientRects().length || !el.textContent?.trim()) continue;
            const r = el.getBoundingClientRect();
            if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1 || (!el.matches('.bw-countin-button') && r.right > button + 1)) cut.add(`${el.className.slice(0, 30)} "${el.textContent.trim().slice(0, 20)}"`);
          }
          const f = s.querySelector<HTMLElement>('.bw-countin-first');
          if (f?.getClientRects().length) first = true;
          const n = s.querySelector('[data-testid="countin-number"]')?.textContent ?? '';
          if (n && n !== numbers[numbers.length - 1]) numbers.push(n);
        };
        // From its first frame on: half built, its size isn't one anybody sees.
        const changes = new MutationObserver(() => {
          if (heights.size) read();
        });
        // The strip comes and goes on <body>: the whole page is watched.
        changes.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
        const frame = () => {
          read();
          if (!over) requestAnimationFrame(frame);
        };
        frame();
      }),
  );

for (const lang of ['de', 'fr'] as const) {
  test.describe(`in ${lang}`, () => {
    test.use({ lang });
    test('@smoke 6/8, two bars, a long first chord and title: nothing is cut and the strip never changes height', async ({ app }) => {
      test.slow();
      await seed(app, { v2: true, bpm: 80, song: { time_signature: '6/8', count_in_bars: 2, start_cue: { first: 'F#m7b5/C#' } } });
      await openLive(app, 'gig');
      const seen = watchCount(app.page);
      await play(app, true);
      await expect(number(app.page)).toHaveText(/^\d$/, { timeout: 8_000 });
      await shot(app.page, `${lang}-six-eight`);
      // On screen for one beat, 0.75 s here: a look once a second can miss it, `seen` reads every change.
      if (process.env.LIVE_SHOTS) {
        await expect(app.page.locator('.bw-countin-first')).toBeVisible({ timeout: 15_000 });
        await shot(app.page, `${lang}-first-chord`);
      }
      const s = await seen;
      expect(s.first).toBe(true);
      expect(s.cut).toEqual([]);
      expect(s.heights, 'one height from the first count to GO').toHaveLength(1);
      // Half time first (one count for the whole bar), then the bar in two, down.
      expect(s.numbers.slice(0, 3)).toEqual(['1', '2', '1']);
    });
  });
}
