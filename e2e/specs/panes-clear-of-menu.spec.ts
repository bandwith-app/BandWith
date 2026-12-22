import { test, expect, type App } from '../fixtures';
import { eventDetail, openEvent, SEED } from '../support/flows';
import { openChatTab, openHubPage } from '../support/hub';
import { openRepertoire, openSong } from '../support/songs';
import { DUO_BOOK, type DuoRegions } from '../support/devices';

/**
 * No column starts under the menu. On a landscape tablet a gig with its chat
 * open beside it began at the window's edge, under the docked menu: its text
 * was cut off on the left. Measured for every pair of columns: what each one
 * shows (text, buttons, fields) stays clear of the menu down the side, on
 * whichever side it is, and of the other column.
 *
 * "Folded": with a song or a member open, the hub's own menu folds away (12-20
 * case 2), so Repertoire and Members are measured before and after.
 * Tent reports the same regions as Laptop pose on the iPhone Duo.
 */

/** What sits under the side menu, or across the other column, in words. */
const misplaced = (app: App) =>
  app.page.evaluate(() => {
    const PANES = '.bw-pane-main, .bw-pane-hub, .bw-hub-shell, .bw-pane-detail';
    const out: string[] = [];
    const shown = (el: Element) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    // A menu down one side (a bar along the bottom is another matter).
    const menus = [...document.querySelectorAll('.bw-nav-bar, .bw-duo-rail')]
      .filter(shown)
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > r.width);
    const panes = [...document.querySelectorAll<HTMLElement>(PANES)].filter((el) => {
      if (!shown(el)) return false;
      const r = el.getBoundingClientRect();
      // In front: one of the points across its middle is its own (a hub's list
      // lies in a layer as wide as the window, with the detail over the rest).
      return [0.15, 0.3, 0.5, 0.7, 0.85].some((x) => document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2)?.closest(PANES) === el);
    });
    /** The part of `r` its scrollers let through (a cut-off title also cuts its own text). */
    const clipped = (el: Element, pane: Element, r: DOMRect, text: boolean) => {
      let { left, right, top, bottom } = r;
      for (let p: Element | null = el; p; p = p.parentElement) {
        if ((text || p !== el) && getComputedStyle(p).overflowX !== 'visible') {
          const b = p.getBoundingClientRect();
          left = Math.max(left, b.left); right = Math.min(right, b.right); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom);
        }
        if (p === pane) break;
      }
      return right - left > 1 && bottom - top > 1 ? { left, right, top, bottom } : null;
    };
    const meet = (a: { left: number; right: number; top: number; bottom: number }, b: { left: number; right: number; top: number; bottom: number }) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    for (const pane of panes) {
      const own = pane.getBoundingClientRect();
      const others = panes
        .filter((p) => p !== pane && !p.contains(pane) && !pane.contains(p))
        .map((p) => p.getBoundingClientRect())
        // A layer that runs on behind this column is not a column beside it.
        .filter((o) => o.left > own.left + 1 || o.right < own.right - 1);
      const name = pane.className.match(/bw-(?:event-detail|chat-detail|hub-shell|pane-\w+)/g)!.pop()!;
      const walk = document.createTreeWalker(pane, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n instanceof Text ? n.parentElement! : (n as Element);
        if (n instanceof Text ? !n.data.trim() : !el.matches('button, a, input, textarea, [role="button"]')) continue;
        if (!shown(el) || el.closest('.sr-only, .bw-nav-bar, .bw-duo-rail')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const box = clipped(el, pane, n instanceof Text ? range.getBoundingClientRect() : el.getBoundingClientRect(), n instanceof Text);
        if (!box) continue;
        const what = `${name}: "${(n.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30)}" at x ${Math.round(box.left)}-${Math.round(box.right)}`;
        if (menus.some((m) => meet(box, m))) out.push(`${what} is under the menu`);
        else if (others.some((o) => meet(box, o))) out.push(`${what} is across the other column`);
      }
    }
    return { menu: menus.length > 0, panes: panes.length, two: document.documentElement.hasAttribute('data-bw-two-pane'), out: out.slice(0, 8) };
  });

const PAIRS: Array<[string, (app: App) => Promise<unknown>]> = [
  ['the Calendar with a gig', async (app) => { await app.tab('Calendar'); await openEvent(app, SEED.wedding); }],
  ['a gig with its chat', async (app) => {
    await eventDetail(app).getByRole('button', { name: new RegExp(app.t('Event chat'), 'i') }).first().click();
    await expect(app.page.locator('.bw-chat-detail').last()).toBeVisible();
  }],
  ['the Chat list with a thread', async (app) => {
    await app.page.reload();
    await app.settle();
    await openChatTab(app);
    await app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
  }],
  ['an event chat with its times and lineup', async (app) => {
    await app.page.reload();
    await app.settle();
    await openChatTab(app);
    await app.page.getByRole('button', { name: new RegExp(`^${SEED.gigToday}(,|$)`) }).first().click();
  }],
  ['the Repertoire', async (app) => { await app.page.reload(); await app.settle(); await openRepertoire(app); }],
  ['the Repertoire with a song', (app) => openSong(app, 'Ferry Lights')],
  ['Members', async (app) => { await app.page.reload(); await app.settle(); await openHubPage(app, 'Members'); }],
  ['Members with a member', (app) => app.page.locator('.bw-hub-shell, .bw-pane-hub').getByRole('button', { name: new RegExp(SEED.members[1]) }).filter({ visible: true }).first().click()],
];

async function everyPair(app: App, menuExpected: boolean) {
  const wrong: Record<string, string[]> = {};
  for (const [name, open] of PAIRS) {
    // A pair that can't be opened is reported with the rest, not instead of it.
    try {
      await open(app);
    } catch (e) {
      wrong[name] = [`could not open it: ${String(e).split('\n')[0]}`];
      continue;
    }
    await app.settle();
    const m = await misplaced(app);
    // The measure itself: columns found, and the menu where it should be.
    const columns = m.two && / with /.test(name) ? 2 : 1;
    if (m.panes < columns) m.out.push(`${m.panes} of ${columns} columns found`);
    if (menuExpected && !m.menu) m.out.push('no menu down the side');
    if (m.out.length) wrong[name] = m.out;
  }
  expect(wrong).toEqual({});
}

test('@smoke no column starts under the menu', async ({ app }, info) => {
  test.setTimeout(120_000);
  await everyPair(app, info.project.name === 'ipad-landscape');
});

test.describe('desktop', () => {
  test.use({ viewport: { width: 1600, height: 900 }, screen: { width: 1600, height: 900 }, isMobile: false, hasTouch: false });
  test('no column starts under the menu', async ({ app }, info) => {
    test.skip(info.project.name !== 'ipad-landscape', 'one desktop run is enough');
    test.setTimeout(120_000);
    await everyPair(app, true);
  });
});

// The iPhone Duo held the other way round: the system column, and the rail in it, on the left.
const turned = (r: DuoRegions): DuoRegions => ({ ...r, status: { ...r.status!, x: 0, edge: 'left' } });
for (const [posture, regions] of [
  ['book', turned(DUO_BOOK)],
  ['open flat', { ...turned(DUO_BOOK), division: null, hinge: { status: 'open', angle: 180 } }],
] as const)
  test.describe(`Duo ${posture}, rail on the left`, () => {
    test.use({ duo: { posture: posture === 'book' ? 'book' : 'open-flat', regions } });
    test('no column starts under the menu @duo-book', async ({ app }) => {
      test.setTimeout(120_000);
      await everyPair(app, true);
    });

    test('what is placed on the leading page starts after the rail, the gig’s color runs under it @duo-book', async ({ app }) => {
      await app.tab('Calendar');
      const starts = await app.page.evaluate(() => {
        const rail = document.querySelector('.bw-duo-rail')!.getBoundingClientRect();
        const lead = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bw-pane-leading-w'));
        const wrong: string[] = [];
        for (const cls of ['bw-rail-sheet bw-leading-sheet', 'bw-pane-leading-float', 'bw-pane-leading-center -translate-x-1/2', 'bw-rail-clear']) {
          const hub = document.body.appendChild(document.createElement('div'));
          hub.className = 'bw-pane-hub';
          const el = hub.appendChild(document.createElement('div'));
          el.className = `${cls} fixed bottom-0`;
          el.textContent = 'Saved';
          const r = el.getBoundingClientRect();
          // The centered pill: in the middle of what the rail leaves free.
          const off = cls.includes('center') ? Math.abs((r.left + r.right) / 2 - (rail.right + lead) / 2) > 12 : false;
          if (off || r.left < rail.right || r.right > lead + 1) wrong.push(`${cls}: x ${Math.round(r.left)}-${Math.round(r.right)}`);
          hub.remove();
        }
        return wrong;
      });
      expect(starts).toEqual([]);
      await openEvent(app, SEED.wedding);
      await PAIRS[1][1](app);
      await app.settle();
      expect((await eventDetail(app).boundingBox())!.x).toBe(0);
    });
  });
