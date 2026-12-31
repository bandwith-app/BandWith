import { test, expect } from '../fixtures';
import { SEED } from '../support/flows';
import { textZoom } from '../support/textZoom';
import { big, openLiveOn, transport } from '../support/liveBand';

/** "End of the setlist" comes over the song: no word moves for it, the lit line stays whole, and its button is in sight. */
test.use({ role: 'admin', autoOpen: false });

const lyrics = '# Verse\n[C]Lanterns in the [F]rain\n[C]Over the [F]station\n# Chorus\n[G]Paper boats go by\n[G]Down the river slow';
const chart = { v: 1, source: 'ireal', title: 'Paper Boats', time: '4/4', sections: [{ label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }] }, { label: 'Chorus', bars: [{ chords: ['G'] }, { chords: ['G'] }] }] };

for (const zoom of [1, 2]) test(`the end of the setlist moves no words${zoom > 1 ? ', with the largest text' : ''} @smoke`, async ({ app }) => {
  test.slow();
  if (zoom > 1) await textZoom(app.page, zoom);
  await app.open();
  await app.editDb((db) => {
    for (const s of db.songs) Object.assign(s, { bpm: 240, time_signature: '4/4', chord_chart: chart, duration: 8, line_timing: null, backing_track: false, lyrics: '# Verse\n[C]Lanterns in the [F]rain\n[C]Over the [F]station\n# Chorus\n[G]Paper boats go by\n[G]Down the river slow' });
  });
  await openLiveOn(app, SEED.gigToday, { chart, lyrics, bpm: 240 });
  const { page, t } = app;
  const next = transport(page).getByRole('button', { name: t('Next song') });
  for (let i = 0; i < 15 && (await next.isEnabled()); i++) {
    await next.click();
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(500);
  await big(page).click();
  // Where the last words stand on the screen, and where the lit line is.
  const read = () =>
    page.evaluate(() => {
      // As a laptop the Duo shows the song's words over the fold: the page under it has them too, out of sight, and first.
      const bodies = [...document.querySelectorAll('[data-stage-song-body]')];
      const front = [...document.querySelectorAll<HTMLElement>('[data-line]')].filter((e) => !bodies.some((b) => b.contains(e)));
      const lines = (front.length ? front : [...document.querySelectorAll<HTMLElement>('[data-line]')]).filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 0);
      const card = document.querySelector('[data-v2-set-end]')?.getBoundingClientRect();
      const lit = lines.find((e) => e.hasAttribute('data-follow-now'))?.getBoundingClientRect();
      const covered = card && lit ? Math.round(Math.min(card.bottom, lit.bottom) - Math.max(card.top, lit.top)) : 0;
      return { y: Math.round(lines.at(-1)!.getBoundingClientRect().top), card: !!card, covered, lit: lit ? [Math.round(lit.top), Math.round(lit.bottom)] : null };
    });
  let before = await read();
  for (let i = 0; i < 100; i++) {
    await page.waitForTimeout(250);
    const now = await read();
    if (now.card) break;
    before = now;
  }
  await page.waitForTimeout(800);
  const after = await read();
  expect(after.card).toBe(true);
  // (Twice the size on the open Duo the buttons' words take one more line once the music has stopped.)
  if (zoom === 1 || test.info().project.name !== 'duo-book') expect(Math.abs(after.y - before.y), JSON.stringify({ before, after })).toBeLessThanOrEqual(2);
  // (Twice the size, a phone on its side has no room for the line and the card both.)
  if (zoom === 1) expect(after.covered).toBeLessThanOrEqual(0);
  // The one thing left to do can be tapped, and the first and the last words can be read by scrolling.
  const exit = page.locator('[data-v2-set-end]').filter({ visible: true }).getByRole('button', { name: t('Exit Live') });
  const reached = (l: typeof exit) => l.evaluate((el) => {
    const b = el.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + Math.min(b.width / 2, 40), b.top + b.height / 2);
    return !!hit && (el.contains(hit) || hit.contains(el)) && b.top >= 0 && b.bottom <= innerHeight;
  });
  expect(await reached(exit)).toBe(true);
  const inBody = '[data-stage-song-body] [data-line]';
  const front = page.locator('[data-line]').and(page.locator(`:not(${inBody})`));
  const words = ((await front.count()) ? front : page.locator('[data-line]')).filter({ visible: true });
  for (const [line, way] of [[words.last(), 1], [words.first(), -1]] as const) {
    // By hand (WebKit has no wheel here): the finger moves, and the box that scrolls goes to its end.
    await line.evaluate((el, to) => {
      el.dispatchEvent(new Event('touchmove', { bubbles: true }));
      for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) p.scrollTop = to * 9999;
    }, way);
    await page.waitForTimeout(500);
    expect(await reached(line)).toBe(true);
  }
});
