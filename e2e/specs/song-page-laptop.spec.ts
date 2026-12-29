import { test, expect, type App } from '../fixtures';
import { textZoom } from '../support/textZoom';
import { editOpenSong, editorPart, openRepertoire, openSong, openSongMenus, pagePlay, songEditor, songPage } from '../support/songs';

/**
 * Duo in Laptop pose: the song page respects the fold. Repertoire 2.0: the
 * music is on the Display and every control on the Deck (song-page-reading has
 * that for the page as it opens); the words used to start on the Deck under a
 * head that held the Display. Its editor too, one with three parts (Easy and
 * Expert before).
 *
 * Release gate 11-29, Duo simulator: the page was one scroller across both
 * halves, and Harbor Lights drew "VERSE 2" on the hinge.
 */

type Band = { top: number; bottom: number };

/** Texts of the song page drawn on the fold band (the top layer there). */
const onFold = (app: App, fold: Band) =>
  songPage(app).evaluate((page, f) => {
    const hits: string[] = [];
    const W = window.innerWidth;
    const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      // What only a screen reader says isn't drawn.
      if (!n.textContent?.trim() || n.parentElement?.closest('.sr-only')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      // What a scroller cuts at its own edge isn't drawn past it: each half of the editor ends where its screen does.
      let over = -Infinity;
      let under = Infinity;
      for (let e = n.parentElement; e && e !== page; e = e.parentElement) {
        if (getComputedStyle(e).overflowY === 'visible') continue;
        const box = e.getBoundingClientRect();
        over = Math.max(over, box.top);
        under = Math.min(under, box.bottom);
      }
      for (const all of range.getClientRects()) {
        const r = { left: all.left, right: all.right, width: all.width, top: Math.max(all.top, over), bottom: Math.min(all.bottom, under), height: 0 };
        r.height = r.bottom - r.top;
        if (r.width < 1 || r.height < 1) continue;
        if (r.bottom <= f.top + 0.5 || r.top >= f.bottom - 0.5) continue;
        const x = Math.min(Math.max((r.left + r.right) / 2, 0), W - 1);
        const y = (Math.max(r.top, f.top) + Math.min(r.bottom, f.bottom)) / 2;
        const top = document.elementFromPoint(x, y);
        if (top && (top === n.parentElement || n.parentElement?.contains(top) || top.contains(n)) && page.contains(top)) {
          hits.push(`${n.textContent.trim().slice(0, 40)} @y${Math.round(r.top)}..${Math.round(r.bottom)}`);
          break;
        }
      }
    }
    return hits;
  }, fold);

test('@laptop the song page keeps its words and controls off the fold', async ({ app, duo }) => {
  const fold = duo!.foldBand!;
  await openRepertoire(app);
  await openSong(app, 'Harbor Lights');
  const page = songPage(app);
  const body = page.locator('[data-song-body]');
  await expect(page.getByText('Harbor lights are burning low')).toBeVisible();

  // As it opens: nothing on the hinge; the words are on the Display.
  expect(await onFold(app, fold), 'on the fold as the page opens').toEqual([]);
  const first = (await page.getByText('Harbor lights are burning low').boundingBox())!;
  expect(first.y + first.height, 'the words start on the Display').toBeLessThanOrEqual(fold.top + 1);
  const box = (await body.boundingBox())!;
  expect(box.y + box.height, 'the music ends before the fold').toBeLessThanOrEqual(fold.top + 0.5);
  await app.check('song page in Laptop pose');

  // Scrolled: the words never cross the fold.
  for (const y of [40, 90, 150, 400]) {
    await body.evaluate((el, top) => el.scrollTo({ top }), y);
    await app.settle();
    expect(await onFold(app, fold), `on the fold, scrolled ${y}px`).toEqual([]);
  }
  await app.check('song page in Laptop pose, scrolled');

  // The one primary stays in reach on the Deck (Play, where Practice was).
  await openSongMenus(app);
  const play = pagePlay(app);
  await expect(play).toBeInViewport({ ratio: 1 });
  expect((await play.boundingBox())!.y).toBeGreaterThanOrEqual(fold.bottom);
  const reachable = await play.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && el.contains(top);
  });
  expect(reachable, 'nothing covers Play').toBe(true);

  // The other views too.
  await body.evaluate((el) => el.scrollTo({ top: 0 }));
  const views = page.getByRole('tablist', { name: app.t('Song view') }).getByRole('tab');
  for (let i = 0; i < (await views.count()); i++) {
    await views.nth(i).click();
    await app.settle();
    expect(await onFold(app, fold), `on the fold, view ${i + 1}`).toEqual([]);
  }
  await app.check('song page in Laptop pose, its views');

  // The editor opens in the page with the same care.
  await editOpenSong(app);
  const editor = songEditor(app);
  for (const part of ['details', 'words', 'chart'] as const) {
    await editorPart(app, part);
    expect(await onFold(app, fold), `on the fold, editor ${part}`).toEqual([]);
    const save = (await editor.getByRole('button', { name: app.t('Save'), exact: true }).boundingBox())!;
    expect(save.y + save.height <= fold.top + 1 || save.y >= fold.bottom - 1, `Save off the fold, ${part}`).toBe(true);
  }
  await app.check('song editor in Laptop pose');
});

/** Chords drawn over the fold whose words are not, whole. */
const chordsAlone = (app: App) =>
  songPage(app).locator('[data-song-body]').evaluate((body) => {
    const cut = body.hasAttribute('data-half-line') ? parseFloat(getComputedStyle(body).getPropertyValue('--half-line')) : 0;
    const end = body.getBoundingClientRect().bottom - cut;
    return [...body.querySelectorAll('[data-line] [data-chord]')]
      .filter((c) => {
        const chord = c.querySelector('.bw-chord')!.getBoundingClientRect();
        const words = c.querySelector('.bw-chord-word')?.getBoundingClientRect();
        return !!words && chord.top + 2 < end && words.bottom > end + 1.5;
      })
      .map((c) => c.textContent);
  });

test('@laptop a line’s chords are never over the fold without their words', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const chords = songPage(app).getByRole('button', { name: app.t('Chords'), exact: true }).first();
  if ((await chords.getAttribute('aria-pressed')) !== 'true') await chords.click();
  const body = songPage(app).locator('[data-song-body]');
  await expect(body.locator('[data-chord]').first()).toBeVisible();
  await app.settle();
  expect(await chordsAlone(app), 'as it opens').toEqual([]);
  await app.check('song page in Laptop pose, with its chords');
  // The strip left empty is still the song: a finger there scrolls it, or swipes to the next one.
  const touched = () => body.evaluate((el) => !!document.elementFromPoint(100, el.getBoundingClientRect().bottom - 2)?.closest('[data-song-body]'));
  expect(await touched(), 'a finger just over the fold').toBe(true);
  for (const y of [15, 30, 45, 60, 90, 140]) {
    await body.evaluate((el, top) => el.scrollTo({ top }), y);
    await app.settle();
    expect(await chordsAlone(app), `scrolled ${y}px`).toEqual([]);
    expect(await touched(), `a finger just over the fold, scrolled ${y}px`).toBe(true);
  }
});

test.describe('with larger text', () => {
  test.use({ autoOpen: false });
  test('@laptop a line’s chords are never over the fold without their words', async ({ app }) => {
    await textZoom(app.page, 2);
    await app.open();
    await openRepertoire(app);
    await openSong(app, 'Paper Boats');
    const chords = songPage(app).getByRole('button', { name: app.t('Chords'), exact: true }).first();
    if ((await chords.getAttribute('aria-pressed')) !== 'true') await chords.click();
    const body = songPage(app).locator('[data-song-body]');
    for (const y of [0, 30, 60, 90, 140, 200]) {
      await body.evaluate((el, top) => el.scrollTo({ top }), y);
      await app.settle();
      expect(await chordsAlone(app), `scrolled ${y}px`).toEqual([]);
    }
    // The title grows when the song is already there (a longer name, larger text): the song has less room, and is cut again where it now ends.
    await body.evaluate((el) => el.scrollTo({ top: 0 }));
    const end = () => body.evaluate((el) => el.clientHeight);
    const before = await end();
    for (const more of [13, 29, 47]) {
      await songPage(app).getByRole('heading', { level: 1 }).evaluate((h, px) => { (h as HTMLElement).style.paddingBottom = `${px}px`; }, more);
      await app.settle();
      expect(await end()).toBeLessThan(before);
      expect(await chordsAlone(app), `the title ${more}px taller`).toEqual([]);
    }
  });
});
