import { test, expect, type App } from '../fixtures';

/**
 * Simulator gate 12-18 (Android, 412 px): Home's band title "VELVET STATIC" ran under the
 * Help (?) button (title 16–261, button 248–292). The title steps down and clamps in the
 * room the header's buttons leave it, at every phone width, short or long name.
 */
test.skip(() => !['android', 'phone-portrait'].includes(test.info().project.name), 'the phone header (the Duo and tablets put its buttons on the rail)');

/** How far the band title's box runs into the first header button (≤ 0: clear of them). */
async function overlap(app: App) {
  return app.page.evaluate(() => {
    const title = [...document.querySelectorAll('h1')].find((h) => h.getBoundingClientRect().width > 0 && h.closest('header, [data-app-header], .sticky'));
    const buttons = [...document.querySelectorAll('button')].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.top < 200 && /Help for this screen|Notifications|Identity/.test(b.getAttribute('aria-label') ?? '');
    });
    if (!title || !buttons.length) return { found: false, overlap: 0, text: title?.textContent ?? '' };
    // The title's box, not its letters: the text is fitted (and clamped) inside the box, and a
    // phone's own fonts can be wider than the test browser's (Android: the text reached 261 px).
    const right = title.getBoundingClientRect().right;
    const left = Math.min(...buttons.map((b) => b.getBoundingClientRect().left));
    return { found: true, overlap: Math.round(right - left), text: title.textContent ?? '' };
  });
}

for (const name of ['Velvet Static', 'The Brooklyn Midnight Horn Collective']) {
  for (const width of [360, 412]) {
    test(`@smoke Home header at ${width} px: "${name}" stays clear of the header buttons`, async ({ app }) => {
      if (name !== 'Velvet Static') {
        await app.editDb((db) => {
          const band = (db.bands as { name: string }[]).find((b) => b.name === 'Velvet Static')!;
          band.name = name;
        });
      }
      await app.page.setViewportSize({ width, height: 900 });
      await app.page.evaluate(() => document.fonts.ready);
      await expect
        .poll(() => overlap(app), { timeout: 5_000 })
        .toMatchObject({ found: true, text: name });
      await expect.poll(async () => (await overlap(app)).overlap, { timeout: 5_000 }).toBeLessThanOrEqual(-4);
    });
  }
}
