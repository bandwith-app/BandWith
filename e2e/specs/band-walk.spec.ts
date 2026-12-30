import { test, expect, type App } from '../fixtures';
import type { Locator } from '@playwright/test';
import { openHub, showHalf, type BandHalf } from '../support/hub';
import { systemBack } from '../support/flows';

/**
 * Every row of both tabs of the Band page: it opens, the lit row (where the list stays on screen) is that one
 * only, and one Back returns to the same tab, the same row and the same place in the scroll.
 */
const list = (app: App, half: BandHalf) => app.page.locator(`[data-left-scroll="identity ${half}"]`).filter({ visible: true }).first();
const rows = (app: App, half: BandHalf) => list(app, half).locator('[data-hub-row]');

const state = (app: App, half: BandHalf) =>
  app.page.evaluate((h) => {
    const el = [...document.querySelectorAll<HTMLElement>(`[data-left-scroll="identity ${h}"]`)].find((e) => e.checkVisibility());
    if (!el) return null;
    const all = [...el.querySelectorAll<HTMLElement>('[data-hub-row]')];
    // On screen: nothing over the list's own middle.
    const r = el.getBoundingClientRect();
    const covered = !all.some((b) => {
      const q = b.getBoundingClientRect();
      const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return !!hit && b.contains(hit);
    });
    return {
      covered: covered || r.width < 2,
      scroll: Math.round(el.scrollTop),
      lit: all.map((b, i) => (b.getAttribute('aria-current') === 'true' ? i : -1)).filter((i) => i >= 0),
      dialogs: [...document.querySelectorAll('[role="dialog"]:not(.bw-pane-hub)')].filter((d) => d.checkVisibility() && d.getBoundingClientRect().width > 0).map((d) => d.getAttribute('aria-label') ?? d.querySelector('h1,h2')?.textContent ?? '?'),
    };
  }, half);

/** No page of the app: on a phone the store opens; on a computer a sheet with both, which one Back closes. */
async function leaveReview(app: App, row: Locator, say: (what: string) => void) {
  // The store is another app: what is asked of the browser is noted, nothing leaves the page.
  await app.page.evaluate(() => {
    const w = window as unknown as { __bwStore: string[] };
    w.__bwStore = [];
    window.open = (url) => (w.__bwStore.push(String(url)), window);
  });
  await row.click();
  await app.settle();
  const sheet = app.page.getByRole('dialog', { name: app.t('Leave a review'), exact: true });
  if (await sheet.count()) {
    await systemBack(app);
    await expect(sheet).toHaveCount(0);
    await app.settle();
    return;
  }
  const asked = await app.page.evaluate(() => (window as unknown as { __bwStore: string[] }).__bwStore);
  if (!/apps\.apple\.com|play\.google\.com/.test(asked.join(' '))) say('neither the store nor the sheet opened');
}

async function walk(app: App, half: BandHalf, problems: string[]) {
  await openHub(app, half);
  await app.settle();
  const count = await rows(app, half).count();
  expect(count, `rows of ${half}`).toBeGreaterThan(3);
  for (let i = 0; i < count; i++) {
    const row = rows(app, half).nth(i);
    const name = ((await row.getAttribute('aria-label')) ?? (await row.innerText())).split('\n')[0];
    const say = (what: string) => problems.push(`${half} / ${name}: ${what}`);
    // Clear of the head that stays on top: a row half under it would be scrolled by the click itself (a short screen).
    await row.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    // Where the click would put it: the pointer over the row first.
    await row.hover();
    await app.settle();
    const before = (await state(app, half))!;
    if (name.includes(app.t('Leave a review'))) {
      await leaveReview(app, row, say);
      expect(await state(app, half), 'Leave a review: the list as it was').toEqual(before);
      continue;
    }
    await row.click();
    await app.settle();
    const open = await state(app, half);
    if (open && !open.covered && open.lit.join() !== String(i)) say(`open, list on screen, lit rows [${open.lit}] instead of [${i}]`);
    await systemBack(app);
    await app.settle();
    const back = await state(app, half);
    if (!back || back.covered) {
      say('one Back did not return to the list on its tab');
      await openHub(app, half);
      await app.settle();
      continue;
    }
    if (Math.abs(back.scroll - before.scroll) > 2) say(`scroll ${before.scroll} became ${back.scroll}`);
    // Where two columns stand, "You & settings" comes back with your profile beside it, its row (the first) lit.
    const lit = half === 'you' && back.lit.join() === '0' ? [] : back.lit;
    if (lit.length) say(`after Back, lit rows [${lit}]`);
    const left = back.dialogs.filter((d) => !(lit.length === 0 && back.lit.join() === '0' && d === app.t('Edit profile')));
    if (left.length > before.dialogs.length) say(`after Back still open: ${left.join(', ')}`);
    await showHalf(app, half);
  }
}

for (const half of ['band', 'you'] as const) {
  test(`@smoke @desktop every row of "${half}" opens, lights and comes back`, async ({ app }) => {
    test.setTimeout(180_000);
    const problems: string[] = [];
    await walk(app, half, problems);
    expect(problems).toEqual([]);
  });
}
