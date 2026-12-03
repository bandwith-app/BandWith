import { test, expect } from '../fixtures';
import { openHubPage } from '../support/hub';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * Release gate 12-03 (main 27247eb5c), seen on the Android emulator:
 *
 * - D1: Practice reader, Paper Boats, text at its biggest. A song a little
 *   longer than the screen folded its header, the scroll was pulled back to
 *   the top, the header opened, the browser put the scroll back, it folded
 *   again… a flip every ~300 ms with nobody touching the phone.
 * - D2: Contracts & docs. The "…" menu of the last card opens upward and its
 *   first items (View, Download PDF) were under the page title: no tap reached them.
 */

test('@smoke Practice reader: the header settles whatever the song length (no folding on its own)', async ({ app }) => {
  // Two phone sizes are enough: the sweep below changes the height itself.
  test.skip(!['android', 'phone-portrait'].includes(test.info().project.name), 'phone profiles only (the test resizes the viewport)');
  // Nine heights, each a slow scroll plus 2.5 s hands off: ~6 s a height on the
  // CI runner (WebKit, phone-portrait), so ~60 s in all. Every step was on time
  // in the CI trace (#461); only the 60 s default ran out at the last height.
  test.slow();
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  await songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) }).click();
  await app.settle();
  const header = app.page.getByTestId('reader-header');
  await expect(header).toBeVisible();
  // The biggest text, as on the emulator (×5).
  const bigger = header.getByRole('button', { name: app.t('Bigger text') });
  for (let i = 0; i < 6 && (await bigger.isEnabled()); i += 1) await bigger.click();
  await expect(bigger).toBeDisabled();

  const width = app.page.viewportSize()!.width;
  const flipsPerHeight: Record<number, number> = {};
  // From "fits" to "a few lines more than the screen": the gate's case (Pixel 7, 815 px) is in the sweep.
  const showControls = header.getByRole('button', { name: new RegExp(`^${app.t('Show controls · {title}', { title: 'Paper Boats' })}`) });
  for (const height of [915, 875, 845, 815, 790, 760, 730, 700, 660]) {
    await app.page.setViewportSize({ width, height });
    // Every pass starts the same way: controls shown, song at the top. Waited
    // for, not timed: on a slow runner the scroll back to the top came after a
    // fixed 500 ms and its opening counted as a flip (CI WebKit 12-03).
    if ((await header.getAttribute('data-collapsed')) !== null) await showControls.click();
    await expect(header).not.toHaveAttribute('data-collapsed');
    await header.evaluate(() => {
      document.querySelector<HTMLElement>('.bw-reader-body')!.scrollTop = 0;
    });
    await expect.poll(() => header.evaluate(() => document.querySelector<HTMLElement>('.bw-reader-body')!.scrollTop)).toBe(0);
    await expect(header).not.toHaveAttribute('data-collapsed');
    flipsPerHeight[height] = await header.evaluate(async (h) => {
      const body = document.querySelector<HTMLElement>('.bw-reader-body')!;
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      // Two frames: the scroll to the top is dispatched before anyone watches.
      await frame();
      await frame();
      let flips = 0;
      const watch = new MutationObserver(() => (flips += 1));
      watch.observe(h, { attributes: true, attributeFilter: ['data-collapsed'] });
      // One slow scroll to the end, as a finger would.
      const max = body.scrollHeight - body.clientHeight;
      for (let y = 10; y <= max; y += 15) {
        body.scrollTop = y;
        await frame();
      }
      body.scrollTop = max;
      // Then hands off for 2.5 s: whatever happens now, the page did on its own.
      await wait(2500);
      watch.disconnect();
      return flips;
    });
  }
  // One fold (or none) per scroll down; never back and forth.
  for (const [height, flips] of Object.entries(flipsPerHeight)) expect(flips, `flips at ${width}×${height}`).toBeLessThanOrEqual(1);
  await app.check('Practice reader, header settled');
});

test('@smoke Contracts: every item of a card\'s "…" menu can be tapped, even when it opens upward', async ({ app }) => {
  await openHubPage(app, 'Contracts & docs');
  const list = app.page.getByRole('list', { name: new RegExp(`^${app.t('Documents ({count})', { count: 0 }).replace(/\s*\(0\)$/, '')}`) }).filter({ visible: true });
  await expect(list).toBeVisible();
  const buttons = list.getByRole('button', { name: new RegExp(`^${app.t('Actions for {title}', { title: '' })}`) });
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);
  const blocked: string[] = [];
  const phone = ['android', 'phone-portrait'].includes(test.info().project.name);
  const size = app.page.viewportSize()!;
  // Phones: also the emulator's 815 px (Pixel 7 with its navigation bar) and a shorter one.
  for (const height of phone ? [size.height, 815, 700] : [size.height]) {
    if (height !== app.page.viewportSize()!.height) await app.page.setViewportSize({ width: size.width, height });
    for (let i = count - 1; i >= 0; i -= 1) {
      const more = buttons.nth(i);
      // The end of the list: the last cards' menus open upward.
      await more.evaluate((b) => b.scrollIntoView({ block: 'end' }));
      await app.settle();
      await more.click();
      const menu = app.page.getByRole('menu').filter({ visible: true });
      await expect(menu).toBeVisible();
      const items = menu.getByRole('menuitem');
      const n = await items.count();
      expect(n, 'menu items').toBeGreaterThan(1);
      for (let j = 0; j < n; j += 1) {
        const hit = await items.nth(j).evaluate((item) => {
          const r = item.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          const inView = y > 0 && y < window.innerHeight && x > 0 && x < window.innerWidth;
          const top = inView ? document.elementFromPoint(x, y) : null;
          return { ok: !!top && item.contains(top), label: item.textContent?.trim() ?? '' };
        });
        if (!hit.ok) blocked.push(`${height}px · ${await more.getAttribute('aria-label')} → ${hit.label}`);
      }
      if (i === count - 1 && height === size.height) await app.check('Contracts, last card menu open');
      await expect(menu, 'the menu stays open until closed').toBeVisible();
      await app.page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
    }
  }
  expect(blocked, 'menu items covered by something else').toEqual([]);
});
