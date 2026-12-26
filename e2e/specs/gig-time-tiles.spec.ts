import { test, expect } from '../fixtures';
import { eventDetail, openEvent } from '../support/flows';

/**
 * Part U · U1.8, one clock per language: in English the gig's Load-in,
 * Soundcheck and Show tiles keep their AM/PM on every screen. A tile narrower
 * than its digits plus the suffix sets the suffix under the digits; it never
 * hides it ("8:30" alone could be the morning). On phones the times share one
 * button (2.0): one pencil changes them all.
 */
test('@smoke the gig time tiles keep AM/PM on screen', async ({ app }) => {
  test.skip(app.locale !== 'en', 'the 12-hour clock is English only');
  await openEvent(app, 'Hudson Valley Wedding');
  const detail = eventDetail(app);
  for (const [i, [label, time]] of ([['Load-in', '3:00'], ['Soundcheck', '4:30'], ['Show', '8:30']] as const).entries()) {
    const tile = detail.getByRole('button', { name: new RegExp(`${label} ${time} PM`, 'i') }).filter({ visible: true }).first();
    await expect(tile).toBeVisible();
    const all = tile.getByText('PM', { exact: true });
    const suffix = (await all.count()) > 1 ? all.nth(i) : all.first();
    await expect(suffix).toBeVisible();
    // Its text matches its name ("8:30 PM", with the space: axe label-content-name-mismatch).
    expect(await tile.textContent()).toContain(`${time} PM`);
    const [t, s] = [await tile.boundingBox(), await suffix.boundingBox()];
    // Inside the tile, not cut by its edge.
    expect(s!.width).toBeGreaterThan(0);
    expect(s!.x + s!.width).toBeLessThanOrEqual(t!.x + t!.width);
    expect(s!.y + s!.height).toBeLessThanOrEqual(t!.y + t!.height);
  }
  await app.check('Gig time tiles with AM/PM');
});
