import { test, expect, type App } from '../fixtures';
import { lastTabName } from '../support/tabs';
import { openChatTab, openHub } from '../support/hub';
import { isWide } from '../support/flows';

/**
 * Part U · U1.5 docked iPad nav (designs a/03, a/04, a/17, a/21): on a tablet
 * the nav is docked to the window's edge instead of floating over the
 * content. Landscape: an 84 px rail down the left edge. Portrait: an 88 px
 * tab bar across the bottom. It stays while a hub is open, and it never
 * covers a row or a button: the content is laid out beside / above it.
 */

const dock = (app: App) => app.page.locator('[data-bw-nav-docked]').filter({ visible: true });

/** Controls outside the nav that the nav paints over (the user can't reach them). */
const coveredByNav = (app: App) =>
  app.page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>('[data-bw-nav-docked]');
    if (!nav) return ['no docked nav'];
    const n = nav.getBoundingClientRect();
    const out: string[] = [];
    document
      .querySelectorAll('button,[role=button],a[href],input,textarea,select,[role=tab],[role=option],li')
      .forEach((e) => {
        if (nav.contains(e) || e.closest('[role=dialog]:not([data-bw-page])')) return;
        const s = getComputedStyle(e);
        if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return;
        const r = e.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        // What is left of it after its scrolling / clipping ancestors.
        let [l, t, rt, b] = [r.left, r.top, r.right, r.bottom];
        for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.overflowX === 'visible' && ps.overflowY === 'visible') continue;
          const pr = p.getBoundingClientRect();
          l = Math.max(l, pr.left); t = Math.max(t, pr.top); rt = Math.min(rt, pr.right); b = Math.min(b, pr.bottom);
        }
        if (rt - l < 1 || b - t < 1) return;
        const x0 = Math.max(l, n.left);
        const x1 = Math.min(rt, n.right);
        const y0 = Math.max(t, n.top);
        const y1 = Math.min(b, n.bottom);
        if (x1 - x0 < 2 || y1 - y0 < 2) return;
        const hit = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
        if (hit && nav.contains(hit)) {
          out.push(`${(e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.tagName).trim().slice(0, 40)} @${Math.round(r.left)},${Math.round(r.top)}`);
        }
      });
    return out.slice(0, 8);
  });

/** Every scroller to its end: the last rows must clear a bottom bar too. */
const scrollAllToEnd = (app: App) =>
  app.page.evaluate(() => {
    document.querySelectorAll<HTMLElement>('*').forEach((e) => {
      const s = getComputedStyle(e);
      if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) e.scrollTop = e.scrollHeight;
    });
  });

const openMembers = async (app: App) => {
  await openHub(app);
  await app.page
    .getByRole('button', { name: new RegExp(`^${app.t('Members ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')}`) })
    .filter({ visible: true })
    .first()
    .click();
  await app.settle();
};

test('@smoke iPad nav is docked to the edge and stays over hubs', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  const { width: W, height: H } = app.page.viewportSize()!;
  const landscape = W > H;

  await expect(dock(app)).toHaveCount(1);
  const box = (await dock(app).boundingBox())!;
  if (landscape) {
    // a/03, a/17: a rail down the whole left edge.
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.y)).toBe(0);
    expect(Math.abs(box.width - 84)).toBeLessThanOrEqual(1);
    expect(Math.round(box.height)).toBe(H);
  } else {
    // a/04, a/21: a tab bar across the whole bottom edge.
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(W);
    expect(Math.round(box.y + box.height)).toBe(H);
    expect(box.height).toBeGreaterThanOrEqual(80);
    expect(box.height).toBeLessThanOrEqual(112);
  }
  // Home: nothing under the nav, at rest (portrait: the column ends above the bar).
  expect(await coveredByNav(app)).toEqual([]);

  // A hub keeps the nav (it used to hide on portrait) and lays out beside it.
  await openMembers(app);
  await expect(dock(app)).toHaveCount(1);
  await expect(app.page.getByRole('button', { name: app.t('Invite the band') }).filter({ visible: true })).toHaveCount(1);
  expect(await coveredByNav(app)).toEqual([]);
  await scrollAllToEnd(app);
  expect(await coveredByNav(app)).toEqual([]);

  // Settings (the identity hub): its last rows end above the bar too (the
  // "Settings & account" row half under the portrait bar took the tap).
  await dock(app).getByRole('button', { name: lastTabName(app.t) }).click();
  await app.settle();
  expect(await coveredByNav(app)).toEqual([]);
  await app.check('Members beside the docked nav');
});

test('@smoke iPad create menu opens beside the docked nav, not over it', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  await dock(app).getByRole('button', { name: app.t('Create') }).click();
  const menu = app.page.getByRole('dialog', { name: app.t('Create') }).filter({ visible: true });
  await expect(menu).toBeVisible();
  const m = (await menu.boundingBox())!;
  const n = (await dock(app).boundingBox())!;
  const overlaps = m.x < n.x + n.width && n.x < m.x + m.width && m.y < n.y + n.height && n.y < m.y + m.height;
  expect(overlaps).toBe(false);
});

test('@smoke iPad conversation: the portrait tab bar steps away, the message field rests at the bottom', async ({ app }) => {
  // keyboard-chat on the iPad gate: with the bar kept over a conversation,
  // the keyboard put it away first and the field dropped 70 px before it
  // climbed above the keyboard (a jump).
  test.skip(!(await isWide(app)), 'tablet windows only');
  const { width: W, height: H } = app.page.viewportSize()!;
  await openChatTab(app);
  await app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
  await app.settle();
  const field = app.page.getByRole('textbox', { name: app.t('Message') }).filter({ visible: true });
  await expect(field).toBeVisible();
  // The composer keeps its own room for the home indicator; the pane adds none
  // (padded twice, the field dropped 40 px when the keyboard took the inset away).
  expect(await app.page.locator('.bw-chat-detail').filter({ visible: true }).first().evaluate((e) => getComputedStyle(e).paddingBottom)).toBe('0px');
  if (W > H) {
    // Landscape: the rail is beside the conversation and stays.
    await expect(dock(app)).toBeVisible();
  } else {
    await expect(dock(app)).toHaveCount(0);
    const f = (await field.boundingBox())!;
    // The composer rests at the window's bottom edge, not 88 px above it.
    expect(f.y + f.height).toBeGreaterThan(H - 70);
  }
});
