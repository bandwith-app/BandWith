import { test, expect, type App } from '../fixtures';

/**
 * Sign in and Forgot password on the iPhone Duo. Open (flat or as a book) their Back was placed in the side column,
 * "under the clock": the real clock block is taller than that, it covered Back, and a tap there opened Control Center
 * (2.0, by hand on the Duo). Closed, the block also lay on Continue with Google's corner. Here nothing to tap is under
 * the block as the simulator draws it, and Back goes back.
 */
test.use({ role: 'admin', lang: 'en' });

type Block = { x: number; y: number; w: number; h: number };

/** What the system draws over the app: the column's own width, and the height measured on the simulator (iOS 27.2). */
async function clockBlock(app: App): Promise<Block | null> {
  return app.page.evaluate(() => {
    const s = (window as unknown as { __bwRegions?: { status?: (Block & { edge?: string }) | null } }).__bwRegions?.status;
    if (!s || s.edge !== 'right') return null;
    const column = s.h >= window.innerHeight - 1;
    return { x: s.x, y: s.y, w: s.w, h: column ? 112 : window.innerWidth < 500 ? 174 : s.h };
  });
}

async function clear(app: App, name: string | RegExp) {
  const s = await clockBlock(app);
  const b = app.page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first();
  const r = (await b.boundingBox())!;
  expect(r, `${name} is there`).not.toBeNull();
  if (!s) return b;
  const under = Math.min(r.x + r.width, s.x + s.w) - Math.max(r.x, s.x) > 1 && Math.min(r.y + r.height, s.y + s.h) - Math.max(r.y, s.y) > 1;
  expect(under, `${name} under the clock (x ${Math.round(r.x)}, y ${Math.round(r.y)}, ${Math.round(r.width)} by ${Math.round(r.height)})`).toBe(false);
  return b;
}

test('@smoke Sign in and Forgot password: Back is never under the clock, and goes back', async ({ app }) => {
  const { page } = app;
  await page.goto('/favicon.svg');
  await page.evaluate(() => localStorage.removeItem('bw-demo-session'));
  await page.goto('/');
  await page.getByRole('button', { name: app.t('Sign in'), exact: true }).filter({ visible: true }).first().click();
  await expect(page.getByPlaceholder('you@yourband.com')).toBeVisible();
  await app.settle();
  await clear(app, app.t('Continue with Google'));
  await clear(app, app.t('Back'));

  await page.getByRole('button', { name: app.t('Forgot password?'), exact: true }).click();
  await expect(page.getByPlaceholder('Your password')).toHaveCount(0);
  await app.settle();
  await (await clear(app, app.t('Back'))).click();
  await expect(page.getByPlaceholder('Your password')).toBeVisible();
  await app.settle();
  await (await clear(app, app.t('Back'))).click();
  await expect(page.getByRole('button', { name: app.t('Get started'), exact: true })).toBeVisible();
});
