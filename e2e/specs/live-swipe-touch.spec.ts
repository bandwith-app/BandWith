import { test, expect, type App } from '../fixtures';
import { openEvent, SEED } from '../support/flows';

/**
 * Live: a finger across the song goes to the next one. With real touch events (the browser's own input, not a
 * mouse and not events made up in the page): the browser may take the finger for its scrolling, and then no swipe
 * ever ends (pointercancel). That is what happened on Android until Dec 26, and no mouse test could see it.
 */
const FIRST = 'Lanterns over the ferry line';
const SECOND = 'Two coffees on the Astoria train';

async function openLive(app: App) {
  const { page } = app;
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('bw-demo-db-v7')), { timeout: 30_000 }).toBe(true);
  await page.evaluate(
    ({ gig, words }) => {
      const k = 'bw-demo-db-v7';
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      const e = db.events.find((x: { title: string }) => x.title === gig);
      const rows = db.setlist_songs.filter((r: { setlist_id: string }) => r.setlist_id === e.setlist_id).sort((a: { position: number }, b: { position: number }) => a.position - b.position);
      words.forEach((line: string, i: number) => {
        const s = db.songs.find((x: { id: string }) => x.id === rows[i].song_id);
        // Long enough to scroll on every screen.
        Object.assign(s, { lyrics: `# Verse\n${line}\n${Array.from({ length: 60 }, (_, n) => `Line ${n + 2} of the song`).join('\n')}`, chord_chart: null, line_timing: null });
      });
      localStorage.setItem(k, JSON.stringify(db));
      localStorage.setItem('bw-song-view', 'lyrics');
      localStorage.setItem('bw-live-v2', 'on');
    },
    { gig: SEED.gigToday, words: [FIRST, SECOND] },
  );
  await app.open();
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
}

test('@smoke Live: a finger sideways goes to the next song and back; up, down and from the edge it stays', async ({ app }, info) => {
  const { page } = app;
  test.skip(page.context().browser()?.browserType().name() !== 'chromium' || !info.project.use.hasTouch, 'real touch events: a touch screen in Chromium');
  await openLive(app);
  const body = page.locator('[data-stage-song-body]').filter({ visible: true }).first();
  // The floor wedge (Laptop pose) has no song to swipe here: its pads step the songs.
  test.skip(!(await body.count()), 'no song body on this device');
  await expect(body.getByText(FIRST)).toBeVisible({ timeout: 15_000 });
  const cdp = await page.context().newCDPSession(page);
  const drag = async (x0: number, y0: number, x1: number, y1: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 10, y: y0 + ((y1 - y0) * i) / 10 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await app.settle();
  };
  const b = (await body.boundingBox())!;
  const vw = page.viewportSize()!;
  const x = Math.min(b.x + b.width / 2, vw.width - 130);
  const y = Math.min(b.y + b.height / 2, vw.height / 2);

  // Reading: the words move, the song stays.
  await drag(x, y, x + 15, y - 110);
  await expect(body.getByText(FIRST)).toBeAttached();
  await drag(x, y, x - 15, y + 110);
  await expect(body.getByText(FIRST)).toBeVisible();
  // From the screen's edge: the phone's own gesture.
  await drag(vw.width - 6, y, vw.width - 200, y);
  await expect(body.getByText(FIRST)).toBeVisible();

  await drag(x + 90, y, x - 90, y + 4);
  await expect(body.getByText(SECOND)).toBeVisible();
  await drag(x - 90, y, x + 90, y + 4);
  await expect(body.getByText(FIRST)).toBeVisible();

  // A finger that didn't mean it: Undo takes the band back.
  await drag(x + 90, y, x - 90, y + 4);
  await page.locator('[data-swipe-undo]').filter({ visible: true }).first().click();
  await expect(body.getByText(FIRST)).toBeVisible();
});
