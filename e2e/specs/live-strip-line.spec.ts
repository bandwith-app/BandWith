import { test, expect } from '../fixtures';
import { largeText } from '../support/largeText';
import { liveTransport } from '../support/live';
import { openLiveOn } from '../support/liveBand';
import { SEED } from '../support/flows';

/** The strip's line under the title is one line for every song, the set's end too: the next title may be cut, the words before it not. */
test.use({ role: 'admin', autoOpen: false });

for (const big of [false, true]) {
  test(`the strip is as tall for every song${big ? ', with larger text' : ''} @smoke`, async ({ app }) => {
    test.slow();
    await openLiveOn(app, SEED.gigToday);
    const { page, t } = app;
    await expect(liveTransport(page)).toBeVisible();
    test.skip((await page.locator('[data-v2-strip-next]').filter({ visible: true }).count()) === 0, 'the setlist stands beside: no strip');
    if (big) await largeText(app, 1.6);
    const next = liveTransport(page).getByRole('button', { name: t('Next song') });
    const lines: { height: number; cut: string[] }[] = [];
    for (let i = 0; i < 7; i++) {
      lines.push(
        await page.locator('[data-v2-strip-next]').filter({ visible: true }).first().evaluate((el) => ({
          height: Math.round(el.getBoundingClientRect().height),
          cut: [...el.querySelectorAll<HTMLElement>('span:not([data-v2-next-title])')]
            // (Words only for a screen reader are one pixel wide.)
            .filter((s) => s.offsetWidth > 1 && (s.scrollWidth > s.clientWidth + 1 || s.getBoundingClientRect().right > el.getBoundingClientRect().right + 1))
            .map((s) => s.textContent ?? ''),
        })),
      );
      if (!(await next.isEnabled())) break;
      await next.click();
      await page.waitForTimeout(600);
    }
    expect([...new Set(lines.map((l) => l.height))]).toHaveLength(1);
    expect(lines.flatMap((l) => l.cut)).toEqual([]);
  });
}

for (const big of [false, true]) {
  test(`on the last song of a named set the next song has the room${big ? ', with larger text' : ''} @smoke`, async ({ app }) => {
    test.slow();
    await app.open();
    await app.editDb((db) => {
      for (const r of db.setlist_songs) if (r.set_number === 1) r.set_name = 'Warm-up';
    });
    await openLiveOn(app, SEED.gigToday);
    const { page, t } = app;
    await expect(liveTransport(page)).toBeVisible();
    const line = page.locator('[data-v2-strip-next]').filter({ visible: true }).first();
    test.skip((await line.count()) === 0, 'the setlist stands beside: no strip');
    if (big) await largeText(app, 1.6);
    const next = liveTransport(page).getByRole('button', { name: t('Next song') });
    for (let i = 0; i < 12 && !(await line.textContent())!.includes('Warm-up'); i++) {
      await next.click();
      await page.waitForTimeout(600);
    }
    await expect(line).toContainText('Warm-up');
    const room = await line.evaluate((el) => {
      const title = el.querySelector('[data-v2-next-title]')!;
      // Whole, or at least near half of the line.
      return title.clientWidth - Math.min(title.scrollWidth, el.clientWidth * 0.35);
    });
    expect(room).toBeGreaterThanOrEqual(-1);
  });
}
