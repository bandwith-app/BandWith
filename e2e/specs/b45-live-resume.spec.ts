import { test, expect, type App } from '../fixtures';
import { openEvent, SEED } from '../support/flows';
import { isLaptop } from '../support/live';

/**
 * Daily use trial, Dec 22 (S2): Live closed at song 3 and opened again was at
 * song 1, still leading. It opens on the song where it was, says so in a line
 * that fits every screen, and the top of the set is one tap away.
 */
const TITLE = SEED.gigToday;
const live = (app: App) => app.page.getByRole('dialog', { name: app.t('Live: {title}', { title: TITLE }) });
/** A button of Live. In Laptop pose the wedge covers Live's own, still there under it: its are the last ones. */
const btn = (app: App, name: string) => {
  const all = app.page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true });
  return isLaptop() ? all.last() : all.first();
};
const openLive = async (app: App) => {
  await app.button('Open Live', { exact: true }).first().click();
  await expect(live(app)).toBeAttached();
  await app.settle();
};
const exitLive = async (app: App) => {
  await app.button('Exit Live', { exact: true }).first().click();
  await expect(live(app)).toHaveCount(0);
  await app.settle();
};
/** The song on screen, by its name (Live's list or song, the wedge in Laptop pose). */
const song = async (app: App) => {
  const { t } = app;
  // The wedge: its counter, "3 / 11" (the clock beside it runs).
  if (isLaptop()) return (await app.page.getByRole('region', { name: t('Now playing') }).getByText(/^\d+\s*\/\s*\d+$/).first().innerText()).trim();
  const label = await live(app).locator('[aria-current="true"]').first().getAttribute('aria-label');
  return label ?? (await live(app).locator('[aria-current="true"]').first().innerText());
};
const fits = async (app: App, name: string) => {
  const box = (await btn(app, name).boundingBox())!;
  const size = app.page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(size.width);
  expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  expect(box.height).toBeGreaterThanOrEqual(43);
};

test.describe('Live opens on the song where it was', () => {
  test.use({ autoOpen: false });

  test('@smoke closed at song 3, opened again, and after the app was closed; then from the top', async ({ app }) => {
    test.slow();
    await app.open();
    await openEvent(app, TITLE);
    await openLive(app);
    const first = await song(app);
    const top = app.button('Start from the top', { exact: true });
    await expect(top).toHaveCount(0);
    await btn(app, 'Next song').click();
    await btn(app, 'Next song').click();
    await app.settle();
    const third = await song(app);
    expect(third).not.toBe(first);

    await exitLive(app);
    await openLive(app);
    expect(await song(app)).toBe(third);
    await expect(btn(app, 'Start from the top')).toBeVisible();
    await fits(app, 'Start from the top');
    await app.check('Live back where it was');

    // The phone closed the app.
    await app.page.reload();
    await app.settle();
    await openEvent(app, TITLE);
    await openLive(app);
    expect(await song(app)).toBe(third);

    await btn(app, 'Start from the top').click();
    await app.settle();
    expect(await song(app)).toBe(first);
    await expect(top).toHaveCount(0);
    await exitLive(app);
    await openLive(app);
    expect(await song(app)).toBe(first);
    await expect(top).toHaveCount(0);
  });
});
