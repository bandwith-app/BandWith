import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED } from '../support/flows';

/**
 * The owner on an iPad, Dec 29: from a gig, Play setlist opened its song with the Repertoire beside it
 * drawn as wide as the window (cut by the song, an empty space before it); the words of Play setlist
 * came out of their button; and the head of the gig, the color of the bar over it, was cut under it with
 * the gig's name gone.
 */
const tabs = (app: App) => eventDetail(app).getByRole('tablist', { name: app.t('Gig workspace') });

async function openSetlist(app: App) {
  await openEvent(app, SEED.gigToday);
  await app.settle();
  test.skip((await tabs(app).count()) === 0, 'Phones: the setlist opens in its own sheet.');
  await tabs(app).getByRole('tab', { name: new RegExp(`^${app.t('Setlist')}`, 'i') }).click();
  await expect(eventDetail(app).locator('[data-gig-setlist-head]')).toBeVisible();
}

test.describe('a gig’s setlist on a wide screen', () => {
  test('the words of its buttons stay inside them @smoke @desktop', async ({ app }) => {
    await openSetlist(app);
    const out = await eventDetail(app).locator('[data-gig-setlist-head] button').evaluateAll((all) =>
      all.flatMap((b) => {
        const box = b.getBoundingClientRect();
        const words = document.createRange();
        words.selectNodeContents(b);
        const w = words.getBoundingClientRect();
        return w.width > 0 && (w.left < box.left + 8 || w.right > box.right - 8) && b.textContent?.trim() ? [`${b.textContent}: ${w.left - box.left} | ${box.right - w.right}`] : [];
      }));
    expect(out).toEqual([]);
  });

  test('Play setlist: the song beside the list, and the list whole in its column @smoke @desktop', async ({ app }) => {
    await openSetlist(app);
    await eventDetail(app).getByRole('button', { name: app.t('Play setlist') }).click();
    const song = app.page.getByTestId('song-page');
    await expect(song).toBeVisible();
    await app.settle();
    const column = app.page.locator('[data-bw-hub-shell="rail"] .bw-hub-column');
    test.skip((await column.count()) === 0, 'Two columns only.');
    const [list, page] = [(await column.boundingBox())!, (await song.boundingBox())!];
    expect(Math.abs(list.x + list.width - page.x)).toBeLessThanOrEqual(2);
    const search = (await column.locator('[data-hub-search] label').first().boundingBox())!;
    expect(search.x + search.width).toBeLessThanOrEqual(page.x);
    // Back is the gig, as it was.
    await song.getByRole('button', { name: app.t('Back') }).first().click();
    await expect(eventDetail(app).locator('[data-gig-setlist-head]')).toBeVisible();
  });
});

test('scrolled under the bar, a gig still says its name, and its head fades instead of being cut @smoke @desktop', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await app.settle();
  const scroller = eventDetail(app).locator('.bw-ed-scroll').first();
  // One single scroll, the name just gone under the bar that comes with it.
  const pinned = eventDetail(app).locator('.bw-ed-pinned');
  const to = (top: number) => scroller.evaluate((el, y) => el.scrollTo({ top: y, behavior: 'auto' }), top);
  await to(10);
  test.skip((await pinned.count()) === 0, 'The open Duo has its bar beside the page.');
  const under = await scroller.evaluate((el) => el.scrollTop + el.querySelector('h1')!.getBoundingClientRect().bottom - document.querySelector('.bw-ed-pinned')!.getBoundingClientRect().bottom + 2);
  await to(0);
  await expect(pinned).toHaveCount(0);
  // (On a phone the bar comes with its row of sections, over the name at once.)
  await to(Math.max(under, 6));
  await expect(app.page.getByTestId('ed-pinned-name')).toBeVisible();
});
