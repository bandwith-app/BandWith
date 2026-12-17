import type { Locator } from '@playwright/test';
import { test, expect } from '../fixtures';
import { SEED, eventDetail, openEvent } from '../support/flows';
import { hubRow, openHubPage } from '../support/hub';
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

test('@smoke Contracts: a second tap on "…" closes its menu, and a tap outside only closes it (gate 2, N1)', async ({ app }) => {
  // Release gate 2 (Android): the backdrop closed the menu on pointerdown, so the click that
  // followed landed on whatever was under the finger: "…" again reopened the menu, another
  // card's "…" opened that one.
  await openHubPage(app, 'Contracts & docs');
  const list = app.page.getByRole('list', { name: new RegExp(`^${app.t('Documents ({count})', { count: 0 }).replace(/\s*\(0\)$/, '')}`) }).filter({ visible: true });
  await expect(list).toBeVisible();
  const buttons = list.getByRole('button', { name: new RegExp(`^${app.t('Actions for {title}', { title: '' })}`) });
  expect(await buttons.count()).toBeGreaterThan(1);
  const menu = app.page.getByRole('menu').filter({ visible: true });
  // A finger where the device has one (the gate's Android): the click comes after the touch ends.
  const touch = !!test.info().project.use.hasTouch;
  const tapAt = (p: { x: number; y: number }) => (touch ? app.page.touchscreen.tap(p.x, p.y) : app.page.mouse.click(p.x, p.y));
  const centre = async (i: number) => {
    const b = (await buttons.nth(i).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  await buttons.first().scrollIntoViewIfNeeded();
  await app.settle();
  await buttons.first().click();
  await expect(menu).toBeVisible();
  // The same "…" again (a real tap at its place: the backdrop is over it).
  let at = await centre(0);
  await tapAt(at);
  await expect(menu).toHaveCount(0);
  await app.page.waitForTimeout(300);
  await expect(menu, 'the second tap closed it for good').toHaveCount(0);
  // Open again, then tap another control (another card's "…" first, else any button beside the menu).
  await buttons.first().click();
  await expect(menu).toBeVisible();
  const menuBox = (await menu.boundingBox())!;
  const vp = app.page.viewportSize()!;
  const beside = (c: { x: number; y: number }) =>
    c.y > 0 && c.y < vp.height && c.x > 0 && c.x < vp.width && !(c.y >= menuBox.y && c.y <= menuBox.y + menuBox.height && c.x >= menuBox.x && c.x <= menuBox.x + menuBox.width);
  const first = await centre(0);
  const candidates = [buttons, app.page.getByRole('button')];
  let target: { x: number; y: number; label: string } | null = null;
  for (const all of candidates) {
    const n = await all.count();
    for (let i = 0; i < n && !target; i += 1) {
      const b = all.nth(i);
      if (!(await b.isVisible())) continue;
      const box = await b.boundingBox();
      if (!box) continue;
      const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      if (Math.abs(c.x - first.x) < 2 && Math.abs(c.y - first.y) < 2) continue;
      if (beside(c) && (await b.evaluate((el, p) => document.elementsFromPoint(p.x, p.y).includes(el), c))) target = { ...c, label: (await b.getAttribute('aria-label')) ?? (await b.innerText()) };
    }
    if (target) break;
  }
  expect(target, 'a control on screen beside the menu').not.toBeNull();
  const url = app.page.url();
  const dialogs = await app.page.getByRole('dialog').filter({ visible: true }).count();
  await tapAt(target!);
  await expect(menu).toHaveCount(0);
  await app.page.waitForTimeout(300);
  await expect(menu, `the tap outside (on "${target!.label}") opened nothing`).toHaveCount(0);
  expect(app.page.url(), `the tap outside (on "${target!.label}") went nowhere`).toBe(url);
  await expect(app.page.getByRole('dialog').filter({ visible: true }), 'no sheet opened').toHaveCount(dialogs);
});

test('@smoke Contracts on the Duo in Laptop pose: summary and filters above the fold, the list on the Deck (gate 2, N3)', async ({ app }) => {
  // Release gate 2: the upright half held only the title over a large empty area; search and
  // filters started on the Deck, leaving two cards there.
  test.skip(test.info().project.name !== 'duo-laptop', 'the Laptop pose only');
  await openHubPage(app, 'Contracts & docs');
  const fold = { top: 455, bottom: 495 };
  const allTab = app.page.getByRole('button', { name: new RegExp(`^${app.t('All')}`) }).filter({ visible: true }).first();
  const list = app.page.getByRole('list', { name: new RegExp(`^${app.t('Documents ({count})', { count: 0 }).replace(/\s*\(0\)$/, '')}`) }).filter({ visible: true });
  await expect(list).toBeVisible();
  // (The search is in the Duo's rail.)
  const tabs = (await allTab.boundingBox())!;
  expect(tabs.y + tabs.height, 'filters above the fold').toBeLessThanOrEqual(fold.top);
  const first = (await list.locator('li').first().boundingBox())!;
  expect(first.y, 'the list starts on the Deck').toBeGreaterThanOrEqual(fold.bottom);
  expect(first.y, 'right at the top of the Deck').toBeLessThanOrEqual(fold.bottom + 48);
  await app.check('Contracts, Duo laptop');
});

test('@smoke Contracts with the mini player on: the last card and "Create document" scroll clear of it (gate 2)', async ({ app }) => {
  // Release gate 2: with a recording loaded, the mini player floated over the last card of
  // Contracts & docs and nothing scrolled it clear. A Drive link keeps the player up (with its
  // error, its tallest state) without any audio.
  const { page } = app;
  await page.route('**://drive.usercontent.google.com/**', (r) => r.fulfill({ status: 403, contentType: 'text/html', body: '<html>403</html>' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('bw-demo-db-v7')), { timeout: 30_000 }).toBe(true);
  await page.evaluate(() => {
    const k = 'bw-demo-db-v7';
    const db = JSON.parse(localStorage.getItem(k) || '{}');
    db.songs.find((x: { title: string }) => x.title === 'Paper Boats').audio_url = 'https://drive.google.com/file/d/1abcdefghijklmnopqrstu/view';
    localStorage.setItem(k, JSON.stringify(db));
  });
  await page.reload();
  await app.settle();
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  await songPage(app).getByRole('tab', { name: app.t('Audio & files'), exact: true }).click();
  await songPage(app).getByRole('button', { name: app.t('Play the recording') }).filter({ visible: true }).first().click();
  const player = page.getByRole('region', { name: app.t('Now playing') });
  await expect(player.getByRole('alert')).toBeVisible({ timeout: 15_000 });
  // Back to the Account hub (the song and Repertoire are full-screen pages on phones, panes
  // elsewhere), until its Contracts row is where a finger can reach it. The player stays.
  const contracts = hubRow(app, 'Contracts & docs');
  const reachable = async (l: ReturnType<typeof page.locator>) =>
    (await l.isVisible()) &&
    l.evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
  for (let i = 0; i < 3 && !(await reachable(contracts)); i += 1) {
    const backs = page.getByRole('button', { name: new RegExp(`^(${app.t('Back')}|${app.t('Go back')})$`) }).filter({ visible: true });
    let went = false;
    for (let j = (await backs.count()) - 1; j >= 0 && !went; j -= 1) {
      if (await reachable(backs.nth(j))) {
        await backs.nth(j).click();
        went = true;
      }
    }
    await app.settle();
    if (!went) break;
  }
  if (!(await reachable(contracts))) await openHubPage(app, 'Contracts & docs');
  else {
    await contracts.click();
    await app.settle();
  }
  await expect(player).toBeVisible();
  const list = page.getByRole('list', { name: new RegExp(`^${app.t('Documents ({count})', { count: 0 }).replace(/\s*\(0\)$/, '')}`) }).filter({ visible: true });
  await expect(list).toBeVisible();
  const last = list.locator('li').last();
  // To the very end of the hub.
  await last.evaluate((el) => {
    let s: HTMLElement | null = el.parentElement;
    while (s && !(s.scrollHeight > s.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
    if (s) s.scrollTop = s.scrollHeight;
  });
  await app.settle();
  const p = (await player.boundingBox())!;
  const overlaps = (b: { x: number; y: number; width: number; height: number }) =>
    b.x < p.x + p.width && b.x + b.width > p.x && b.y < p.y + p.height && b.y + b.height > p.y;
  const card = (await last.boundingBox())!;
  expect(overlaps(card), `last card ${JSON.stringify(card)} under the player ${JSON.stringify(p)}`).toBe(false);
  const create = page.getByRole('button', { name: app.t('Create document') }).filter({ visible: true });
  if (await create.count()) {
    const c = (await create.first().boundingBox())!;
    expect(overlaps(c), `"Create document" ${JSON.stringify(c)} under the player ${JSON.stringify(p)}`).toBe(false);
  }
  await app.check('Contracts, mini player on, scrolled to the end');
});

test('@smoke Contracts: a card\'s "…" menu never opens over its own button, nor under the bar (gate 2, Duo Laptop)', async ({ app }) => {
  // Release gate 2: on the Duo in Laptop pose the second card's menu fit neither under nor over
  // its "…" on the Deck, so it rested over the button: a second tap on "…" hit one of its items.
  await openHubPage(app, 'Contracts & docs');
  const list = app.page.getByRole('list', { name: new RegExp(`^${app.t('Documents ({count})', { count: 0 }).replace(/\s*\(0\)$/, '')}`) }).filter({ visible: true });
  await expect(list).toBeVisible();
  const buttons = list.getByRole('button', { name: new RegExp(`^${app.t('Actions for {title}', { title: '' })}`) });
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);
  const menu = app.page.getByRole('menu').filter({ visible: true });
  const covered: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const more = buttons.nth(i);
    await more.scrollIntoViewIfNeeded();
    await app.settle();
    await more.click();
    await expect(menu).toBeVisible();
    await app.page.waitForTimeout(200);
    const hit = await more.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top?.closest('[role="menu"]') ? (top.textContent ?? '').trim() : null;
    });
    if (hit !== null) covered.push(`${await more.getAttribute('aria-label')} → under "${hit}"`);
    // And nothing lies over the menu: beside its button on the Deck it reached under the Duo's
    // floating bar (z 190 over the menu's 168), the bar's avatar over "Delete"'s icon (sim, 12-03).
    const hidden = await menu.evaluate((m) =>
      Array.from(m.querySelectorAll('[role="menuitem"]')).flatMap((item) => {
        const r = item.getBoundingClientRect();
        return [0.12, 0.5, 0.88]
          .map((f) => document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2))
          .filter((top) => !top || !item.contains(top))
          .map((top) => `"${(item.textContent ?? '').trim()}" under ${top?.getAttribute('aria-label') ?? top?.tagName ?? 'nothing'}`);
      }),
    );
    for (const h of hidden) covered.push(`${await more.getAttribute('aria-label')} → ${h}`);
    await app.page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  }
  expect(covered, 'menu items over their own "…", or under something else').toEqual([]);
});

test('@smoke Home, Calendar, Chat and a gig’s detail with the mini player on (its error state too): their end scrolls clear of it (gate 3, N4)', async ({ app }) => {
  // Release gate 3, 12-03: Duo closed, a recording playing, Home scrolled to the very end: the last
  // Quick actions row (To-do lists, Contracts, Analytics) stayed under the mini player. #464 gave the
  // hub pages its clearance; the app's own column (Home, Calendar, Chat…) had none.
  const { page } = app;
  await page.route('**://drive.usercontent.google.com/**', (r) => r.fulfill({ status: 403, contentType: 'text/html', body: '<html>403</html>' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('bw-demo-db-v7')), { timeout: 30_000 }).toBe(true);
  await page.evaluate(() => {
    const k = 'bw-demo-db-v7';
    const db = JSON.parse(localStorage.getItem(k) || '{}');
    db.songs.find((x: { title: string }) => x.title === 'Paper Boats').audio_url = 'https://drive.google.com/file/d/1abcdefghijklmnopqrstu/view';
    localStorage.setItem(k, JSON.stringify(db));
  });
  await page.reload();
  await app.settle();
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  await songPage(app).getByRole('tab', { name: app.t('Audio & files'), exact: true }).click();
  await songPage(app).getByRole('button', { name: app.t('Play the recording') }).filter({ visible: true }).first().click();
  const player = page.getByRole('region', { name: app.t('Now playing') });
  await expect(player.getByRole('alert')).toBeVisible({ timeout: 15_000 });

  const under: string[] = [];
  // The Drive message keeps the player in its error state, two lines taller (gate 3 measured it on
  // Android: 575–707 instead of 635–707): the room it needs follows its real height.
  /** Scrolled to its end, the page's last text and controls rest 12 px or more above the player. */
  const endsClear = async (label: string, col: Locator) => {
    const p = (await player.boundingBox())!;
    const hidden = await col.evaluate((c, pr) => {
      const out: string[] = [];
      for (const el of Array.from(c.querySelectorAll<HTMLElement>('button, a, [role="button"], h2, h3, p, li'))) {
        const r = el.getBoundingClientRect();
        // The player's own region, and the bars pinned under it by design.
        if (r.width === 0 || r.height === 0 || el.closest('[role="region"], [data-testid="ed-primary-bar"], [data-testid="ed-answer-bar"]')) continue;
        if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
        const across = r.left < pr.x + pr.width && r.right > pr.x;
        // Within the 12 px gap, or under the player (rounding: half a pixel).
        const tooLow = r.bottom > pr.y - 12 + 0.5 && r.top < pr.y + pr.height;
        // Only what the page ends with can't scroll clear: the rest scrolls past the player.
        const nearEnd = r.bottom > c.getBoundingClientRect().bottom - 400;
        if (across && tooLow && nearEnd) out.push(`${(el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30)} ${Math.round(r.top)}–${Math.round(r.bottom)}`);
      }
      return out;
    }, p);
    for (const h of hidden) under.push(`${label}: ${h} within 12 px of the player ${Math.round(p.y)}–${Math.round(p.y + p.height)}`);
  };
  for (const tab of ['Home', 'Calendar', 'Chat']) {
    // Back out of the song and Repertoire (full-screen pages on phones) until the tab can be tapped.
    // Chat's tab reads "Chat, 2 unread" with messages waiting.
    const go = page.getByRole('button', { name: new RegExp(`^${app.t(tab)}(,|$)`) }).filter({ visible: true }).first();
    const reachable = async (l: ReturnType<typeof page.locator>) =>
      (await l.count()) > 0 &&
      (await l.isVisible()) &&
      l.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
    for (let i = 0; i < 4 && !(await reachable(go)); i += 1) {
      const backs = page.getByRole('button', { name: new RegExp(`^(${app.t('Back')}|${app.t('Go back')})$`) }).filter({ visible: true });
      let went = false;
      for (let j = (await backs.count()) - 1; j >= 0 && !went; j -= 1) {
        if (await reachable(backs.nth(j))) {
          await backs.nth(j).click();
          went = true;
        }
      }
      if (!went) await page.keyboard.press('Escape');
      await app.settle();
    }
    await go.click();
    await app.settle();
    await expect(player).toBeVisible();
    const main = page.locator('.bw-pane-main').filter({ visible: true }).first();
    await main.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await app.settle();
    await endsClear(tab, main);
  }

  // A gig's detail (Rider & stage, the gate's page): its end clears the player too, the player
  // resting on the pinned Next step bar ("Complete: setlist, rider +1"), which stays under it.
  await page.keyboard.press('Escape');
  await openEvent(app, SEED.corporateGig);
  const detail = eventDetail(app);
  const rider = detail.getByRole('tab', { name: new RegExp(`^${app.t('Rider & stage')}`, 'i') }).filter({ visible: true });
  if (await rider.count()) await rider.first().click();
  await app.settle();
  await expect(detail.getByTestId('ed-primary-bar')).toBeVisible();
  // The page scrolls, or in Laptop pose the sheet on the Deck does (the page stays put).
  await detail.evaluate((d) => {
    const box = Array.from(d.querySelectorAll<HTMLElement>('.bw-ed-scroll, .bw-ed-sheet')).find((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY));
    box?.setAttribute('data-e2e-scroller', '');
  });
  const scroll = detail.locator('[data-e2e-scroller]');
  await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await app.settle();
  await endsClear('Gig detail', scroll);
  expect(under, 'the end of a page under the mini player').toEqual([]);
});

test('@smoke Laptop pose, the mini player up (its error state too): nothing on the Deck stays under it, Home and Calendar (gate 3, N7)', async ({ app }) => {
  // Final re-gate on f36b8f50c, Duo in Laptop pose: the Deck (the lower half) kept room for the tab bar
  // only. Under the player sat Home's View analytics and Calendar's Past events archive; under the
  // taller error player, Home's Create tiles (Gig, Rehearsal, Quote) and Calendar's Gig / Rehearsal too.
  test.skip(test.info().project.name !== 'duo-laptop', 'the Laptop pose only');
  const { page } = app;
  await page.route('**://drive.usercontent.google.com/**', (r) => r.fulfill({ status: 403, contentType: 'text/html', body: '<html>403</html>' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('bw-demo-db-v7')), { timeout: 30_000 }).toBe(true);
  await page.evaluate(() => {
    const k = 'bw-demo-db-v7';
    const db = JSON.parse(localStorage.getItem(k) || '{}');
    db.songs.find((x: { title: string }) => x.title === 'Paper Boats').audio_url = 'https://drive.google.com/file/d/1abcdefghijklmnopqrstu/view';
    localStorage.setItem(k, JSON.stringify(db));
  });
  await page.reload();
  await app.settle();
  const player = page.getByRole('region', { name: app.t('Now playing') });
  const reachable = async (l: Locator) =>
    (await l.count()) > 0 &&
    (await l.isVisible()) &&
    l.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
  const goTo = async (tab: string) => {
    const go = page.getByRole('button', { name: new RegExp(`^${app.t(tab)}(,|$)`) }).filter({ visible: true }).first();
    for (let i = 0; i < 4 && !(await reachable(go)); i += 1) {
      const backs = page.getByRole('button', { name: new RegExp(`^(${app.t('Back')}|${app.t('Go back')})$`) }).filter({ visible: true });
      let went = false;
      for (let j = (await backs.count()) - 1; j >= 0 && !went; j -= 1) {
        if (await reachable(backs.nth(j))) {
          await backs.nth(j).click();
          went = true;
        }
      }
      if (!went) await page.keyboard.press('Escape');
      await app.settle();
    }
    await go.click();
    await app.settle();
  };
  const under: string[] = [];
  // Ferry Lights: the player's one-line state. Paper Boats (Drive says no): its taller error state.
  for (const [song, state] of [['Ferry Lights', 'player'], ['Paper Boats', 'error player']] as const) {
    await openRepertoire(app);
    await openSong(app, song);
    await songPage(app).getByRole('tab', { name: app.t('Audio & files'), exact: true }).click();
    await songPage(app).getByRole('button', { name: app.t('Play the recording') }).filter({ visible: true }).first().click();
    await expect(player).toBeVisible({ timeout: 15_000 });
    if (state === 'error player') await expect(player.getByRole('alert')).toBeVisible({ timeout: 15_000 });
    for (const tab of ['Home', 'Calendar']) {
      await goTo(tab);
      await expect(player).toBeVisible();
      const deck = page.locator('.bw-fold-deck').filter({ visible: true }).first();
      // Scrolled to its end, nothing the Deck holds rests under the player or within 12 px of it.
      await deck.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await app.settle();
      const p = (await player.boundingBox())!;
      const hidden = await deck.evaluate((d, pr) => {
        const out: string[] = [];
        for (const el of Array.from(d.querySelectorAll<HTMLElement>('button, a, [role="button"]'))) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || el.closest('[role="region"]')) continue;
          if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
          const across = r.left < pr.x + pr.width && r.right > pr.x;
          const tooLow = r.bottom > pr.y - 12 + 0.5 && r.top < pr.y + pr.height;
          if (across && tooLow) out.push(`${(el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30)} ${Math.round(r.top)}–${Math.round(r.bottom)}`);
        }
        return out;
      }, p);
      for (const h of hidden) under.push(`${tab}, ${state} ${Math.round(p.y)}–${Math.round(p.y + p.height)}: ${h}`);
    }
  }
  expect(under, 'a control on the Deck under the mini player').toEqual([]);
});
