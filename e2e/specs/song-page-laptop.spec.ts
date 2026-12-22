import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * Duo in Laptop pose: the song page (Part U · U2.4) respects the fold like
 * the hubs do. Its head (title, chips, views) holds the Display; the words,
 * notes and the pinned Practise bar lie on the Deck. Its Editor (block 3) too.
 *
 * Release gate 11-29, Duo simulator: the page was one scroller across both
 * halves, and Harbor Lights drew "VERSE 2" on the hinge.
 */

type Band = { top: number; bottom: number };

/** Texts and controls of the song page drawn on the fold band (the top layer there). */
const onFold = (app: App, fold: Band) =>
  songPage(app).evaluate((page, f) => {
    const hits: string[] = [];
    const W = window.innerWidth;
    const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width < 1 || r.height < 1) continue;
        if (r.bottom <= f.top + 0.5 || r.top >= f.bottom - 0.5) continue;
        const x = Math.min(Math.max((r.left + r.right) / 2, 0), W - 1);
        const y = (Math.max(r.top, f.top) + Math.min(r.bottom, f.bottom)) / 2;
        const top = document.elementFromPoint(x, y);
        if (top && (top === n.parentElement || n.parentElement?.contains(top) || top.contains(n)) && page.contains(top)) {
          // Only what shows: a line scrolled under the pinned head is hidden by it.
          let covered = false;
          for (let e: Element | null = top; e && e !== page; e = e.parentElement) {
            if (e.classList.contains('bw-song-head') && !e.contains(n)) covered = true;
          }
          if (!covered) hits.push(`${n.textContent.trim().slice(0, 40)} @y${Math.round(r.top)}..${Math.round(r.bottom)}`);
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
  await expect(page.getByText('Harbor lights are burning low')).toBeVisible();

  // As it opens: nothing on the hinge; the words start on the Deck.
  expect(await onFold(app, fold), 'on the fold as the page opens').toEqual([]);
  const tabs = (await page.getByRole('tablist').boundingBox())!;
  expect(tabs.y + tabs.height, 'the tabs rest on the Display').toBeLessThanOrEqual(fold.top + 1);
  const first = (await page.getByText('Harbor lights are burning low').boundingBox())!;
  expect(first.y, 'the words start on the Deck').toBeGreaterThanOrEqual(fold.bottom - 1);
  await app.check('song page in Laptop pose');

  // Scrolled: the words pass under the head, never across the fold.
  for (const y of [40, 90, 150, 400]) {
    await page.evaluate((el, top) => el.scrollTo({ top }), y);
    await app.settle();
    expect(await onFold(app, fold), `on the fold, scrolled ${y}px`).toEqual([]);
  }
  await app.check('song page in Laptop pose, scrolled');

  // The one primary stays in reach on the Deck, clear of its bar.
  const practise = page.getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) });
  await expect(practise).toBeInViewport({ ratio: 1 });
  const p = (await practise.boundingBox())!;
  expect(p.y).toBeGreaterThanOrEqual(fold.bottom);
  const reachable = await practise.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && el.contains(top);
  });
  expect(reachable, 'Practice is not under the Deck bar').toBe(true);
  // ...and no line shows through between it and the screen's bottom edge.
  await page.evaluate((el) => el.scrollTo({ top: 0 }));
  await app.settle();
  const under = await page.evaluate((el, y) => {
    const out: string[] = [];
    const walker = document.createTreeWalker(el.querySelector('[role="tabpanel"]')!, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.height < 1 || r.bottom <= y || r.top >= window.innerHeight) continue;
        const top = document.elementFromPoint(Math.max(1, r.left + 4), Math.min(window.innerHeight - 1, Math.max(r.top, y) + 1));
        if (top && n.parentElement?.contains(top)) out.push(n.textContent.trim().slice(0, 40));
      }
    }
    return out;
  }, p.y + p.height);
  expect(under, 'words showing under the Practice bar').toEqual([]);

  // The other views too.
  for (const view of ['Chords', 'Chart']) {
    await page.evaluate((el) => el.scrollTo({ top: 0 }));
    await page.getByRole('tablist', { name: app.t('Song view') }).getByRole('tab', { name: app.t(view), exact: true }).click();
    await app.settle();
    expect(await onFold(app, fold), `on the fold, ${view}`).toEqual([]);
  }
  await app.check('song page in Laptop pose, Chart');

  // Block 3: the Editor opens in the page with the same split (head on the Display, fields on the Deck).
  await page.evaluate((el) => el.scrollTo({ top: 0 }));
  await page.getByRole('button', { name: app.t('Editor'), exact: true }).click();
  await app.settle();
  const editor = page.getByTestId('song-editor');
  await expect(editor).toBeVisible();
  expect(await onFold(app, fold), 'on the fold, editor (Easy)').toEqual([]);
  const modes = (await editor.getByRole('group', { name: app.t('Editor mode') }).boundingBox())!;
  expect(modes.y + modes.height, 'Easy / Expert rest on the Display').toBeLessThanOrEqual(fold.top + 1);
  const save = (await editor.getByRole('button', { name: app.t('Save'), exact: true }).boundingBox())!;
  expect(save.y, 'Save is on the Deck').toBeGreaterThanOrEqual(fold.bottom);
  await app.check('song editor in Laptop pose');
  await editor.getByRole('group', { name: app.t('Editor mode') }).getByRole('button', { name: app.t('Expert'), exact: true }).click();
  for (const tab of ['Words', 'Chords', 'Structure', 'Voices', 'Timing']) {
    await page.evaluate((el) => el.scrollTo({ top: 0 }));
    await editor.getByRole('tablist', { name: app.t('Editor sections') }).getByRole('tab', { name: app.t(tab), exact: true }).click();
    await app.settle();
    expect(await onFold(app, fold), `on the fold, editor ${tab}`).toEqual([]);
  }
  await app.check('song editor in Laptop pose, Timing');
});
