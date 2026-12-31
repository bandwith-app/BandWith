import { test, expect, type App } from '../fixtures';
import { openEvent, SEED, intoLive, liveOptions, systemBack } from '../support/flows';
import { openLiveOn, member, big, state, transport } from '../support/liveBand';
import { openSetlistView, songOnScreen } from '../support/live';
import { openRepertoire } from '../support/songs';
import { DUO_BOOK, DUO_CLOSED_P, type DuoRegions } from '../support/devices';

/** What the last walk before 2.2 found: a wrong answer said, a question nobody asked for, and Live's lists and signs. */
const TITLE = SEED.gigToday;
const shown = (app: App, name: string | RegExp) => app.page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true });
const regions = (app: App, r: DuoRegions, w: number, h: number) =>
  app.page.evaluate(([x, vw, vh]) => (window as unknown as { __bwApplyRegions: (y: unknown) => void }).__bwApplyRegions({ ...(x as object), viewport: { w: vw, h: vh } }), [r, w, h] as const);

test('@smoke @desktop a yes to a date still possible says you are free', async ({ app }) => {
  await app.open();
  // The only admin: nobody else is told, so the line says the answer itself.
  await app.editDb((db) => {
    for (const m of db.band_members) if (m.user_id !== '10000001-0000-4000-8000-000000000001') m.role = 'member';
  });
  await openEvent(app, 'Jazz Club Night');
  await shown(app, app.t("I'm free")).last().click();
  await expect(app.page.getByText(app.t("You said you're free"), { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(app.page.getByText(app.t("You can't make it"), { exact: true }).filter({ visible: true })).toHaveCount(0);
});

test('@smoke @desktop a rehearsal started from a gig closes with no question when nothing was touched', async ({ app }) => {
  await app.open();
  await openEvent(app, TITLE);
  await shown(app, new RegExp(app.t('Add a rehearsal'))).last().click();
  await app.settle();
  // Its songs and subs come in by themselves.
  await app.page.waitForTimeout(1200);
  const page = app.page.getByRole('button', { name: new RegExp(`^${app.t('Create rehearsal')}`) }).filter({ visible: true });
  await expect(page.first()).toBeVisible();
  await systemBack(app);
  await app.settle();
  await expect(app.page.getByText(app.t('Save this rehearsal as a draft?'))).toHaveCount(0);
  await expect(page).toHaveCount(0);
});

test('@smoke @desktop a long setlist in Live keeps the names of its sets', async ({ app }) => {
  test.slow();
  await openLiveOn(app, TITLE);
  await app.page.evaluate((title) => {
    const key = 'bw-demo-db-v7';
    const db = JSON.parse(localStorage.getItem(key) || '{}');
    const gig = db.events.find((e: { title: string }) => e.title === title);
    const mine = db.setlist_songs.filter((s: { setlist_id: string }) => s.setlist_id === gig.setlist_id);
    const has = new Set(mine.map((s: { song_id: string }) => s.song_id));
    let position = Math.max(...mine.map((s: { position: number }) => s.position));
    for (const song of db.songs.filter((s: { id: string; band_id: string }) => s.band_id === gig.band_id && !has.has(s.id)).slice(0, 14))
      db.setlist_songs.push({ ...mine[0], id: crypto.randomUUID(), song_id: song.id, position: (position += 1), set_number: 2 });
    localStorage.setItem(key, JSON.stringify(db));
  }, TITLE);
  await app.page.reload();
  await app.settle();
  if (!(await app.page.locator('[data-bw-live-root]').filter({ visible: true }).count())) {
    await openEvent(app, TITLE);
    await intoLive(app);
  }
  await app.settle();
  const names = app.page.locator('[data-bw-live-root] [data-set-head]').filter({ visible: true });
  if (!(await names.count())) await openSetlistView(app);
  await expect(names.first()).toBeAttached();
  const heights = await names.evaluateAll((els) => els.map((el) => [el.getBoundingClientRect().height, parseFloat(getComputedStyle(el).lineHeight)]));
  expect(heights.length).toBeGreaterThan(1);
  for (const [height, line] of heights) expect(height).toBeGreaterThanOrEqual(Math.floor(line));
});

test('@smoke under Live’s Options nothing of Live can be tapped', async ({ app }) => {
  await openLiveOn(app, TITLE);
  await liveOptions(app, app.page.locator('[data-bw-live-root]').first()).click();
  await app.settle();
  const reached = await transport(app.page).getByRole('button').evaluateAll((els) =>
    els
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      })
      .map((el) => el.getAttribute('aria-label')),
  );
  expect(reached).toEqual([]);
  // A tap beside the sheet closes it, the upright half of the Duo folded as a laptop too.
  await app.page.mouse.click(8, 8);
  await app.settle();
  await expect(app.page.locator('[data-v2-options-sheet]').filter({ visible: true })).toHaveCount(0);
  await expect(app.page.locator('[data-bw-live-root]').first()).toBeAttached();
});

test('@smoke a song being read in the locked repertoire says the band is playing', async ({ app }) => {
  test.slow();
  await openLiveOn(app, TITLE);
  const lead = app.page;
  await state(lead, 'play');
  await lead.context().addInitScript(() => {
    (window as unknown as { __bwLockDevice: unknown }).__bwLockDevice = { platform: 'ios', idleMs: 600_000, result: 'ok' };
  });
  const page = await member(app, TITLE);
  await state(page, 'following');
  const theirs = { ...app, page, settle: app.settle } as App;
  await page.evaluate(() => void Object.assign((window as unknown as { __bwLockDevice: object }).__bwLockDevice, { idleMs: 1 }));
  await page.waitForTimeout(30);
  await page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));
  await page.evaluate(() => void Object.assign((window as unknown as { __bwLockDevice: object }).__bwLockDevice, { idleMs: 600_000 }));
  const row = page.locator('[data-all-songs]').filter({ visible: true }).first();
  if (!(await row.count())) await openSetlistView(theirs);
  await row.click();
  const rep = page.locator('[data-bw-lock-rep]');
  await rep.locator('[data-locked-song]').nth(1).click();
  await lead.bringToFront();
  await big(lead).click();
  await state(lead, 'going');
  await page.bringToFront();
  // Reading: a touch now and then keeps the song there, so it is this page that has to say it.
  const says = rep.locator('[data-band-plays]').filter({ visible: true });
  await expect(async () => {
    await page.mouse.click(2, 2);
    await expect(says).toHaveCount(1, { timeout: 400 });
  }).toPass({ timeout: 15_000 });
  await rep.getByRole('button', { name: app.t('Back to Live'), exact: true }).filter({ visible: true }).last().click();
  await expect(rep).toHaveCount(0);
  await expect(songOnScreen(page)).toBeVisible();
  await page.close();
});

test('@smoke the song open beside the list is in sight after the Duo is folded and opened', async ({ app }) => {
  test.skip(test.info().project.name !== 'duo-book', 'the Duo, book to closed to book');
  await app.open();
  await openRepertoire(app);
  const last = app.page.getByTestId('rep-song-row').filter({ visible: true }).last();
  await last.scrollIntoViewIfNeeded();
  await last.click();
  await app.settle();
  const lit = app.page.locator('[data-testid="rep-song-row"][aria-current="true"]').filter({ visible: true }).first();
  await expect(lit).toBeInViewport();
  await app.page.setViewportSize({ width: 466, height: 678 });
  await regions(app, DUO_CLOSED_P, 466, 678);
  await app.settle();
  await app.page.setViewportSize({ width: 951, height: 669 });
  await regions(app, DUO_BOOK, 951, 669);
  await app.settle();
  await expect(lit).toBeInViewport({ ratio: 0.9 });
});

test('@smoke a list read with nothing opened keeps its place when the device is folded or turned, and back', async ({ app }) => {
  const duo = test.info().project.name === 'duo-book';
  test.skip(!duo && test.info().project.name !== 'ipad-landscape', 'the Duo folded, the tablet turned');
  await app.open();
  await openRepertoire(app);
  const list = app.page.locator('[data-left-scroll^="repertoire list"]').filter({ visible: true }).first();
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await app.page.waitForTimeout(400);
  const last = app.page.getByTestId('rep-song-row').filter({ visible: true }).last();
  await expect(last).toBeInViewport();
  const { width, height } = app.page.viewportSize()!;
  await app.page.setViewportSize(duo ? { width: 466, height: 678 } : { width: height, height: width });
  if (duo) await regions(app, DUO_CLOSED_P, 466, 678);
  await app.settle();
  await expect(last).toBeInViewport();
  await app.page.setViewportSize({ width, height });
  if (duo) await regions(app, DUO_BOOK, 951, 669);
  await app.settle();
  await expect(last).toBeInViewport();
});

test('@smoke a search cleared, then the device turned: the list is where it was', async ({ app }) => {
  const duo = test.info().project.name === 'duo-book';
  test.skip(!duo && test.info().project.name !== 'ipad-landscape', 'the Duo folded, the tablet turned');
  await app.open();
  await openRepertoire(app);
  const field = app.page.getByRole('searchbox').filter({ visible: true }).first();
  const list = app.page.locator('[data-left-scroll^="repertoire list"]').filter({ visible: true }).first();
  await field.fill('e');
  await app.settle();
  await list.evaluate((el) => el.scrollTo(0, 220));
  await app.page.waitForTimeout(400);
  await field.fill('');
  await app.settle();
  await list.evaluate((el) => el.scrollTo(0, 220));
  await app.page.waitForTimeout(400);
  const { width, height } = app.page.viewportSize()!;
  await app.page.setViewportSize(duo ? { width: 466, height: 678 } : { width: height, height: width });
  if (duo) await regions(app, DUO_CLOSED_P, 466, 678);
  await app.settle();
  await app.page.setViewportSize({ width, height });
  if (duo) await regions(app, DUO_BOOK, 951, 669);
  await app.settle();
  expect(Math.abs((await list.evaluate((el) => el.scrollTop)) - 220)).toBeLessThan(90);
});

test('@smoke the row open beside the list is in sight after the tablet is turned and turned back', async ({ app }) => {
  test.skip(test.info().project.name !== 'ipad-landscape', 'the tablet, sideways to upright to sideways');
  await app.open();
  await openRepertoire(app);
  const last = app.page.getByTestId('rep-song-row').filter({ visible: true }).last();
  await last.scrollIntoViewIfNeeded();
  await last.click();
  await app.settle();
  const lit = app.page.locator('[data-testid="rep-song-row"][aria-current="true"]').filter({ visible: true }).first();
  await expect(lit).toBeInViewport();
  const { width, height } = app.page.viewportSize()!;
  await app.page.setViewportSize({ width: height, height: width });
  await app.settle();
  await app.page.setViewportSize({ width, height });
  await app.settle();
  await expect(lit).toBeInViewport({ ratio: 0.9 });
  // Scrolled away from by hand to look for another one: turning doesn't bring it back.
  const list = app.page.locator('[data-left-scroll^="repertoire list"]').filter({ visible: true }).first();
  await list.evaluate((el) => {
    el.dispatchEvent(new Event('touchstart', { bubbles: true }));
    el.scrollTo(0, 0);
  });
  await app.page.waitForTimeout(400);
  await expect(lit).not.toBeInViewport();
  await app.page.setViewportSize({ width: height, height: width });
  await app.settle();
  await app.page.setViewportSize({ width, height });
  await app.settle();
  await expect(lit).not.toBeInViewport();
});
