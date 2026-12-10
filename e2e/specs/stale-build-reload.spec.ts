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
