import { test, expect } from '../fixtures';

/**
 * A file of the app that cannot load while the page opens (a release replaced
 * it, or a reload cancelled it): the app reloads once, by itself, and comes
 * up. No uncaught error on the way: Vite's import() gave `undefined` and
 * React.lazy broke on it (CI 2026-12-10, home-type-colours on duo-book).
 * "@smoke": the slip was seen on the Duo in book posture.
 */
test.use({ autoOpen: false });

test('@smoke a part of the app that fails to load reloads the page once, with no JS error', async ({ app }) => {
  let pages = 0;
  app.page.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === app.page.mainFrame()) pages++;
  });
  // The old page never gets its main screen; the reloaded one does.
  let failed = 0;
  await app.page.route(/\/assets\/AuthenticatedApp-[^/]+\.js$/, (route) => {
    if (pages > 1) return route.continue();
    failed++;
    return route.abort('failed');
  });
  await app.open();
  expect(failed, 'the main screen failed to load at first').toBeGreaterThan(0);
  expect(pages, 'the page opened, then reloaded once').toBe(2);
  await app.check('Home after the reload');
});

/**
 * Left while it still opens (a link, an address typed, a second refresh): the browser cancels the file
 * that was loading. That is not a release: the app took it for one, reloaded, and the page asked for
 * never came (CI 2026-12-22, bell-count on duo-closed).
 */
for (const [how, wait] of [['at once', 0], ['after two seconds', 2000]] as const) {
  test(`@smoke a page left while it opens is left alone: the next one answers ${how}`, async ({ app }) => {
    const pages: string[] = [];
    app.page.on('request', (r) => {
      if (r.isNavigationRequest() && r.frame() === app.page.mainFrame()) pages.push(new URL(r.url()).search);
    });
    let held = 0;
    await app.page.route(/\/assets\/AuthenticatedApp-[^/]+\.css$/, async (route) => {
      if (pages.length > 1) return route.continue();
      held++; // never answered: still loading when the page is left
    });
    await app.page.route(/\?next=1$/, async (route) => {
      await new Promise((r) => setTimeout(r, wait));
      await route.continue();
    });
    await app.page.goto('/');
    await expect.poll(() => held).toBeGreaterThan(0);
    await app.page.goto('/?next=1');
    expect(pages, 'the page, then the one asked for, and no reload').toEqual(['', '?next=1']);
    await app.settle();
    expect(await app.page.evaluate(() => sessionStorage.getItem('bw_stale_build_reload_at')), 'not taken for a release').toBeNull();
    await app.check('Home on the page asked for');
  });
}
