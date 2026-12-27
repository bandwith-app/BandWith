import { test, expect, type App } from '../fixtures';
import type { Locator } from '@playwright/test';
import { openEvent, SEED } from '../support/flows';
import { holdStop, isLaptop, liveStop } from '../support/live';

/**
 * Live v2 (plan part D, direction A on phones), as everybody has it: Stage
 * mode opens on the song with one strip on top (song · next · section bar ·
 * Options) and the labelled transport at the bottom (Prev · state · Next).
 * With the switch turned off: live-switch-off and stage-song-only.
 */

const DB = 'bw-demo-db-v7';
const bars = (...c: string[]) => c.map((x) => ({ chords: [x] }));
const CHART = {
  v: 1,
  source: 'ireal',
  title: 'Superstition',
  time: '4/4',
  sections: [
    { label: 'Verse 1', bars: bars('C', 'F', 'G', 'C') },
    { label: 'Chorus', bars: bars('F', 'G', 'F', 'C') },
    { label: 'Verse 2', bars: bars('C', 'F', 'G', 'C') },
    { label: 'Chorus', bars: bars('F', 'G', 'F', 'C') },
    { label: 'Bridge', bars: bars('Am', 'F', 'C', 'G') },
    { label: 'Chorus', bars: bars('F', 'G', 'F', 'C') },
  ],
};
// Long enough to show how the song flows down the screen (one column, or two from 1000 px).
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
  '# Chorus',
  '[F]Hold on [G]tight',
  '[F]Hold on, the [C]night',
  '# Bridge',
  '[Am]Every corner [F]feels like mine',
  '[C]Hold the beat, hold the [G]line',
  '# Chorus',
  '[F]Hold on [G]tight',
  '[F]Hold on, the [C]night',
].join('\n');

/**
 * Live's own Options. The event page under it has an Options button too (U2.2 part 2), and in
 * the Duo's Laptop pose Live's transport sits in the fold split, outside [data-bw-stage].
 */
const liveOptions = (app: App) =>
  app.page.locator('button[data-v2-options]').filter({ visible: true }).and(app.page.getByRole('button', { name: app.t('Options'), exact: true })).first();

async function openV2(app: App) {
  const { page } = app;
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate((k) => !!localStorage.getItem(k), DB), { timeout: 30_000 }).toBe(true);
  await page.evaluate(
    ({ k, chart, lyrics }) => {
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      const s = db.songs.find((x: { title: string }) => x.title === 'Superstition');
      Object.assign(s, { bpm: 120, time_signature: '4/4', chord_chart: chart, lyrics, line_timing: null, backing_track: false });
      // Demo references default to the New York area (the seed is shared with every spec: only here).
      const gig = db.events.find((x: { title: string }) => x.title === 'Rooftop Session');
      if (gig) Object.assign(gig, { venue_name: 'Brooklyn Bowl', venue_address: '61 Wythe Ave', venue_city: 'Brooklyn, NY' });
      localStorage.setItem(k, JSON.stringify(db));
      localStorage.setItem('bw-song-view', 'chords');
      localStorage.setItem('bw-live-v2', 'on');
    },
    { k: DB, chart: CHART, lyrics: LYRICS },
  );
  await app.open();
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
}

/**
 * Transport labels and icons that don't fit their button: none, on any device. Every text line
 * and icon sits inside its button, 8 px clear of its edges (a pill's curve), and nothing is cut.
 */
async function transportOverflow(transport: Locator) {
  // The no-leader state is a status, not a button: its words count too (Codex on #585).
  return transport.locator('button, [role="status"]').evaluateAll((buttons) =>
    buttons.flatMap((b) => {
      const out: string[] = [];
      const r = b.getBoundingClientRect();
      const inset = 8;
      const name = b.getAttribute('aria-label') ?? (b.textContent ?? '').trim();
      const spills = (q: DOMRect) => q.width > 0 && (q.left < r.left + inset - 0.5 || q.right > r.right - inset + 0.5);
      const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement!;
        const text = (n.textContent ?? '').trim();
        if (!text || el.closest('.bw-acc-char') || el.getClientRects().length === 0) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const q of Array.from(range.getClientRects())) if (spills(q)) out.push(`${name}: "${text}" spills (${Math.round(q.left - r.left)} px from the left, ${Math.round(r.right - q.right)} px from the right)`);
      }
      for (const svg of Array.from(b.querySelectorAll('svg'))) if (svg.getClientRects().length && spills(svg.getBoundingClientRect())) out.push(`${name}: an icon spills`);
      for (const el of Array.from(b.querySelectorAll('*'))) {
        if (el.closest('.bw-acc-char') || getComputedStyle(el).overflowX === 'visible') continue;
        if (el.scrollWidth > el.clientWidth + 1) out.push(`${name}: "${(el.textContent ?? '').trim()}" cut (${el.scrollWidth} > ${el.clientWidth})`);
      }
      return out;
    }),
  );
}

/**
 * Where a strip title wraps inside a word ("SEPTEMBE / R" on the closed Duo, 12-14): every line
 * after the first must start after a space. Returns the cuts as "SEPTEMBE|R".
 */
async function midWordBreaks(title: Locator) {
  return title.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const cuts: string[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent ?? '';
      const range = document.createRange();
      let prevTop: number | null = null;
      let spaceSince = false;
      for (let i = 0; i < text.length; i++) {
        if (/\s/.test(text[i])) {
          spaceSince = true;
          continue;
        }
        range.setStart(n, i);
        range.setEnd(n, i + 1);
        const q = range.getClientRects()[0];
        if (!q) continue;
        if (prevTop !== null && q.top > prevTop + 2 && !spaceSince && !/[-/]/.test(text[i - 1])) cuts.push(`${text.slice(0, i)}|${text.slice(i)}`);
        prevTop = q.top;
        spaceSince = false;
      }
    }
    return cuts;
  });
}

test.describe('Live v2 screen', () => {
  test.use({ autoOpen: false });

  test('@smoke opens on the song: strip, rail or top deck by layout, labelled transport at the bottom, Options in one sheet', async ({ app }, info) => {
    await openV2(app);
    const { page } = app;
    // liveLayout() on the live screen's own box: B's rail when it is landscape and >= 1000 px,
    // the top deck on a portrait tablet-sized box, else A's strip; the Duo folded like a laptop has
    // the title row over the song and the deck on the flat half. Exactly one of them.
    const heads = ['[data-v2-rail]', '[data-v2-top-deck]', '[data-v2-strip]', '.bw-fold-display [data-v2-title-row]'];
    await expect.poll(async () => (await Promise.all(heads.map((h) => page.locator(h).count()))).reduce((a, b) => a + b, 0)).toBe(1);
    const transport = page.locator('[data-v2-transport]');
    await expect(transport).toBeVisible();
    // Live owns the screen in every posture: one transport (strict locator above), and no app or
    // event chrome over it (the Duo rail, laid flat along the Deck in Laptop pose; the tablet nav).
    await expect(page.locator('html')).toHaveAttribute('data-bw-live-v2', '');
    // …and always takes the full-screen layout: across both panes, no list pane beside it.
    await expect(page.locator('html')).toHaveAttribute('data-bw-stage-full', '');
    if (!isLaptop()) {
      const stage = (await page.locator('[data-bw-stage]').boundingBox())!;
      const w = page.viewportSize()!.width;
      expect(stage.x).toBeLessThanOrEqual(1);
      expect(stage.x + stage.width).toBeGreaterThanOrEqual(w - 1);
    }
    // The Duo's clock is a block, not a full column (closed or open flat, portrait): with the rail
    // gone Live fills the width (16 px gutters); only what sits level with the block steps aside.
    if (info.project.name === 'duo-closed' || info.project.name === 'duo-open') {
      const w = page.viewportSize()!.width;
      const block = (await page.evaluate(() => (window as unknown as { __bwRegions?: { status?: { x: number; y: number; w: number; h: number } } }).__bwRegions?.status))!;
      for (const sel of ['[data-v2-transport]', '[data-stage-song-body]']) {
        const box = (await page.locator(sel).first().boundingBox())!;
        expect(box.x + box.width, `${sel} reaches the screen's edge, less the gutter`).toBeGreaterThanOrEqual(w - 16 - 1);
      }
      const underClock = await page.locator('[data-bw-stage]').evaluate(
        (stage, b) =>
          Array.from(stage.querySelectorAll('button, h2, p, li'))
            .map((el) => {
              // What is really drawn: the box clipped by every scrolling or clipping ancestor
              // (a long setlist's last dots sit past the strip's edge, out of sight).
              const r = el.getBoundingClientRect();
              let { left, top, right, bottom } = r;
              for (let a = el.parentElement; a && a !== stage.parentElement; a = a.parentElement) {
                const cs = getComputedStyle(a);
                if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
                const c = a.getBoundingClientRect();
                left = Math.max(left, c.left); top = Math.max(top, c.top);
                right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
              }
              return { el, r: { width: Math.max(0, right - left), top, bottom, right } };
            })
            .filter(({ r }) => r.width > 0 && r.bottom > r.top && r.top < b.y + b.h && r.bottom > b.y && r.right > b.x + 1)
            .map(({ el }) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)),
        block,
      );
      expect(underClock, 'nothing under the clock').toEqual([]);
    }
    // The strip's title is never cut either: in a narrow strip (the closed Duo on its side) the number
    // goes above it and the title takes up to two lines, the same full title as everywhere else.
    for (const title of await page.locator('[data-v2-strip-title]').all()) {
      if (!(await title.isVisible())) continue;
      await expect(title).toHaveText(/^superstition$/i);
      const cut = await title.evaluate((el) => ({ w: el.scrollWidth > el.clientWidth + 1, h: el.scrollHeight > el.clientHeight + 1 }));
      expect(cut, 'the strip title is cut').toEqual({ w: false, h: false });
    }
    // The approved layout for each device, without touching Full screen.
    const expected: Record<string, string> = { 'ipad-landscape': '[data-v2-rail]', 'ipad-portrait': '[data-v2-top-deck]', 'phone-portrait': '[data-v2-strip]' };
    if (expected[info.project.name]) await expect(page.locator(expected[info.project.name])).toBeVisible();
    for (const chrome of await page.locator('.bw-duo-rail, .bw-nav-bar').all()) await expect(chrome).toBeHidden();
    // The title has priority: "SUPERSTITION" (12 characters) is never cut short where the title row shows
    // (key · BPM and the role chip wrap below it on the Duo's Laptop top half).
    for (const h of await page.locator('[data-v2-title-row] h2').all()) {
      if (!(await h.isVisible())) continue;
      await expect(h).toHaveText(/^superstition$/i);
      const cut = await h.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(cut, 'the song title is ellipsized').toBe(false);
    }
    await expect(transport.getByRole('button', { name: app.t('Previous song') })).toBeVisible();
    // The demo user leads tonight's gig: Play, counted in.
    await expect(transport.getByRole('button', { name: app.t('Play: count in the band, then the song starts') })).toBeVisible();
    expect.soft(await transportOverflow(transport), 'transport labels fit their buttons').toEqual([]);
    // Every transport control is at least 56 px tall.
    for (const b of await transport.locator('button').all()) {
      const box = await b.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(56);
    }
    // A wide bar is full, for who leads: Prev, Play, Stop and Next side by side, none smaller than the others' place.
    if ((await transport.boundingBox())!.width >= 560) {
      const four = await transport.evaluate((el) =>
        [...el.querySelectorAll('button:not([data-v2-options])')].map((b) => b.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right, width: r.width })).sort((a, b) => a.left - b.left),
      );
      expect(four).toHaveLength(4);
      for (let i = 1; i < 4; i += 1) expect(four[i].left - four[i - 1].right, `the room before button ${i + 1}`).toBeLessThanOrEqual(8);
      expect(Math.abs(four[2].width - four[3].width), 'Stop as wide as Next').toBeLessThanOrEqual(1);
      expect(four[0].width, 'Prev is large').toBeGreaterThanOrEqual(110);
      // Read from a stand: the artist and the key in one size, 14 px or more; the bar's words larger than that.
      const sizes = await page.locator('[data-v2-rail] [data-artist-key]').evaluateAll((els) => els.flatMap((el) => [el, ...el.querySelectorAll('[data-moved], [data-by]')]).map((el) => parseFloat(getComputedStyle(el).fontSize)));
      expect(new Set(sizes).size, `one size in the rows: ${sizes}`).toBeLessThanOrEqual(1);
      for (const s of sizes) expect(s).toBeGreaterThanOrEqual(14);
      expect(await transport.locator('[data-state] .bw-button-sm').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(14);
    }
    // The transport sits under the song, inside the screen.
    const vp = page.viewportSize()!;
    const tBox = (await transport.boundingBox())!;
    expect(tBox.y + tBox.height).toBeLessThanOrEqual(vp.height + 1);
    if (process.env.V2_SHOTS) await page.screenshot({ path: `${process.env.V2_SHOTS}/${info.project.name}-song.png` });
    await app.check('live v2, song');

    // ♭ / ♯ at the letters' size and weight (Geist has no glyph for them: they are drawn).
    const accidentalSizes = (root: Locator) =>
      root.locator('[data-acc]').evaluateAll((els) =>
        els.map((el) => {
          const svg = el.querySelector('svg')!.getBoundingClientRect();
          const text = el.parentElement!;
          const size = parseFloat(getComputedStyle(text).fontSize);
          // A capital letter in the same text, for the cap height.
          const probe = document.createElement('span');
          probe.textContent = 'E';
          probe.style.cssText = 'display:inline-block;line-height:1;';
          text.appendChild(probe);
          const cap = probe.getBoundingClientRect().height;
          probe.remove();
          return { ratio: svg.height / size, toCap: svg.height / cap, width: svg.width, visible: getComputedStyle(el.querySelector('svg path')!).stroke !== 'none' };
        }),
      );
    const checkAccidentals = async (root: Locator) => {
      const sizes = await accidentalSizes(root);
      expect(sizes.length, 'the song key E♭m has a drawn ♭').toBeGreaterThan(0);
      for (const a of sizes) {
        expect(a.ratio).toBeGreaterThan(0.7);
        expect(a.ratio).toBeLessThan(0.95);
        expect(a.toCap).toBeGreaterThan(0.6);
        expect(a.width).toBeGreaterThan(2);
        expect(a.visible).toBe(true);
      }
    };
    const titleRow = page.locator('[data-v2-title-row]');
    if (await titleRow.count()) await checkAccidentals(titleRow.first());

    await liveOptions(app).click();
    const sheet = page.getByRole('dialog', { name: app.t('Options') });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: app.t('Exit Live') })).toBeVisible();
    // The transpose row says the key: E♭m, drawn on every device.
    await checkAccidentals(sheet);
    if (process.env.V2_SHOTS) await page.screenshot({ path: `${process.env.V2_SHOTS}/${info.project.name}-options.png` });
    await sheet.getByRole('button', { name: app.t('Close') }).click();
    await expect(sheet).toHaveCount(0);

    // Play: the count-in, then the section bar lights the verse. No bar grows over the words.
    const wordsTop = () => page.locator('[data-stage-song-body], .bw-fold-display').filter({ visible: true }).last().evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const stoppedTop = await wordsTop();
    await transport.getByRole('button', { name: app.t('Play: count in the band, then the song starts') }).click();
    await expect(liveStop(app)).toBeEnabled({ timeout: 15_000 });
    await expect(page.locator('[data-section-bar] [data-now], [data-v2-section-map] [data-now]').first()).toBeVisible({ timeout: 15_000 });
    expect(await wordsTop(), 'the words’ place is the same before Play and while the song plays').toBe(stoppedTop);
    // Wide screens: the NOW box and the lime chord in the song are the same chord in every frame.
    if (await page.locator('[data-v2-now-next]').count()) {
      const pairs = await page.evaluate(
        () =>
          new Promise<string[][]>((done) => {
            const out: string[][] = [];
            // 120 frames or 3 s, whichever comes first (a slow CI runner paints few frames): a missing
            // NOW box or lit chord fails below instead of hanging until the test's timeout.
            let frames = 0;
            const until = performance.now() + 3000;
            const read = () => {
              const box = document.querySelector('[data-v2-now-next] [aria-label]')?.getAttribute('aria-label') ?? '';
              const el = document.querySelector('[data-stage-song-body] [data-follow-chord="now"]');
              const lit = (el?.querySelector('.bw-chord') ?? el)?.textContent?.trim() ?? '';
              if (box && lit) out.push([box.replace(/^[^:]*:\s*/, ''), lit]);
              if (++frames < 120 && performance.now() < until) requestAnimationFrame(read);
              else done(out);
            };
            requestAnimationFrame(read);
          }),
      );
      expect(pairs.length).toBeGreaterThan(0);
      expect(pairs.filter(([a, b]) => a !== b)).toEqual([]);
    }
    if (isLaptop()) {
      // The upright half scrolls to the lit line; the title row stays pinned in sight.
      await page.waitForTimeout(1500);
      const half = (await page.locator('.bw-fold-display').boundingBox())!;
      const row = (await page.locator('.bw-fold-display [data-v2-title-row]').boundingBox())!;
      expect(row.y).toBeGreaterThanOrEqual(half.y - 1);
      expect(row.y + row.height).toBeLessThanOrEqual(half.y + half.height + 1);
    }
    expect.soft(await transportOverflow(transport), 'transport labels fit their buttons while playing').toEqual([]);
    if (process.env.V2_SHOTS) {
      // After GO has faded (within a beat): the song as the band reads it.
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${process.env.V2_SHOTS}/${info.project.name}-playing.png` });
    }
    await holdStop(app);
    await expect(transport.getByRole('button', { name: app.t('Play: count in the band, then the song starts') })).toBeVisible();

    // iPad landscape in full screen: the whole width, B's side rail.
    if (info.project.name === 'ipad-landscape') {
      await liveOptions(app).click();
      await page.getByRole('dialog', { name: app.t('Options') }).getByRole('switch', { name: new RegExp('^' + app.t('Full screen')) }).click();
      await page.getByRole('dialog', { name: app.t('Options') }).getByRole('button', { name: app.t('Close') }).click();
      await expect(page.locator('[data-v2-rail]')).toBeVisible();
      // From 1000 px wide the song reads in two columns.
      await expect(page.locator('[data-bw-stage]')).toHaveAttribute('data-lyric-cols', '2');
      await expect(page.locator('[data-stage-song-body] .columns-2')).toHaveCount(1);
      await transport.getByRole('button', { name: app.t('Play: count in the band, then the song starts') }).click();
      await expect(liveStop(app)).toBeEnabled({ timeout: 15_000 });
      await expect(page.locator('[data-v2-rail] [data-v2-now-next]')).toBeVisible({ timeout: 15_000 });
      // The count-in is over and GO has faded.
      if (process.env.V2_SHOTS) await page.waitForTimeout(3000);
      if (process.env.V2_SHOTS) await page.screenshot({ path: `${process.env.V2_SHOTS}/${info.project.name}-full.png` });
      await holdStop(app);
      // Leaving Full screen (the system bars) keeps Live's own full-screen layout.
      await liveOptions(app).click();
      await page.getByRole('dialog', { name: app.t('Options') }).getByRole('switch', { name: new RegExp('^' + app.t('Full screen')) }).click();
      await page.getByRole('dialog', { name: app.t('Options') }).getByRole('button', { name: app.t('Close') }).click();
      await expect(page.locator('html')).toHaveAttribute('data-bw-stage-full', '');
      await expect(page.locator('[data-v2-rail]')).toBeVisible();
    }

    // Exit live (Options): back on the same event page, panes and chrome as they were.
    await liveOptions(app).click();
    await page.getByRole('dialog', { name: app.t('Options') }).getByRole('button', { name: app.t('Exit Live') }).click();
    await expect(page.locator('[data-bw-stage]')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-bw-stage-full', /.*/);
    await expect(page.locator('html')).not.toHaveAttribute('data-bw-live-v2', /.*/);
    await expect(app.button('Open Live', { exact: true }).first()).toBeVisible();
    // The list pane beside the event is back on two-pane layouts, the Duo rail too.
    if (info.project.name === 'ipad-landscape' || info.project.name === 'duo-book') await expect(page.getByText(app.t('Upcoming'), { exact: true }).first()).toBeVisible();
    if (info.project.name === 'duo-book' || info.project.name === 'duo-closed') await expect(page.locator('.bw-duo-rail').first()).toBeVisible();
  });
});

const stripOnYourOwn = (lang?: 'pt') => async ({ app }: { app: App }, info: { project: { name: string } }) => {
  // The closed Duo on its side, turned the other way from the profile (G2 Duo sim, 12-14): the clock is a
  // block at the top left and iOS reports that column as an 84 px inset on the left. The strip there was
  // 83 px wide (the column cleared twice) and SUPERSTITION ran under Options.
  if (info.project.name === 'duo-closed-landscape') {
    await app.page.addInitScript(() => {
      const r = { status: { x: 0, y: 0, w: 84, h: 82, edge: 'top' }, division: null, hinge: { status: 'closed', angle: 0 }, viewport: { w: 678, h: 466 } };
      const w = window as unknown as { __bwRegions: unknown; __bwApplyRegions?: (x: unknown) => void };
      w.__bwRegions = r;
      document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.style.setProperty('--safe-area-inset-left', '84px');
        w.__bwApplyRegions?.(r);
      });
    });
  }
  await openV2(app);
  const { page } = app;
  const transport = page.locator('[data-v2-transport]');
  await expect(transport).toBeVisible();
  const next = transport.getByRole('button', { name: app.t('Next song') });
  const seen: string[] = [];
  for (let i = 0; i < 10; i++) {
    let checked = 0;
    for (const title of await page.locator('[data-v2-strip-title]').all()) {
      if (!(await title.isVisible())) continue;
      checked++;
      seen.push((await title.textContent()) ?? '');
      expect(await midWordBreaks(title), 'a strip title wraps inside a word').toEqual([]);
      const cut = await title.evaluate((el) => ({ w: el.scrollWidth > el.clientWidth + 1, h: el.scrollHeight > el.clientHeight + 1 }));
      expect(cut, 'the strip title is cut').toEqual({ w: false, h: false });
      // ...and its letters stay inside its own button, not under Options (12-14, closed Duo on its side).
      const spill = await title.evaluate((el) => {
        const box = el.closest('button')!.getBoundingClientRect();
        const r = document.createRange();
        r.selectNodeContents(el);
        const text = r.getBoundingClientRect();
        return Math.max(0, Math.round(text.right - box.right), Math.round(box.left - text.left));
      });
      // 1 px: sub-pixel rounding, as FitText's own fit check allows.
      expect(spill, 'the strip title runs out of its button').toBeLessThanOrEqual(1);
    }
    // Phones and the closed Duo show the strip; a wide layout has its own title row instead.
    if (info.project.name.startsWith('duo-closed') || info.project.name.startsWith('phone')) expect(checked, 'no strip title on screen').toBeGreaterThan(0);
    // The no-leader state's words fit their box too (12-14: "WAITIN…" on the closed Duo on its side).
    expect(await transportOverflow(transport), 'transport words cut or spilling' + (lang ? ` (${lang})` : '')).toEqual([]);
    if (!(await next.isEnabled())) break;
    await next.click();
    await app.settle();
  }
  // Next moved through the set.
  if (seen.length) expect(new Set(seen).size, 'Next did not move').toBeGreaterThan(1);
};

test.describe('Live v2 strip, a member on their own', () => {
  test.use({ autoOpen: false, role: 'member' });

  test('@smoke no leader, stepping through the set: every title wraps between words, never inside one', stripOnYourOwn());
});

test.describe('Live v2 strip, a member on their own, in Portuguese (the longest words)', () => {
  test.use({ autoOpen: false, role: 'member', lang: 'pt' });

  test('@smoke no leader: "Aguardando o líder" and every title fit, whole words', stripOnYourOwn('pt'));
});
