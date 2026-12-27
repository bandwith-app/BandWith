import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openEvent, eventOption, SEED, quoteMore, quotePage } from '../support/flows';
import { EVENT_IDS } from '../support/event';

/**
 * Urgent 12-20 (iPhone Duo, Laptop pose and tent): the Deck bar's floating
 * pill (Close + profile) lay over the quote editor's Save & share, so a tap
 * on its left half closed the editor instead of saving: the actions lay at
 * the end of the Deck's form and scrolled under the bar. Every footer action
 * of the editor must be whole on screen and the one thing a tap reaches,
 * across its whole width and height, wherever the form is scrolled to.
 * Runs on every profile (tent reports the same regions as Laptop pose).
 */
const GALA = '10000385-0000-4000-8000-000000000901';
const editor = (app: App) => app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();

type Rest = 'top' | 'middle' | 'end' | 'brought into view' | 'bottom edge';

/**
 * Leave every scroller around the button where a hand (or focus, VoiceOver,
 * a script's scrollIntoView) leaves it: at the top of the form, halfway, at
 * its end, brought into view, or with the button's bottom on the screen's
 * bottom edge (where a swipe left it on the simulator, under the pill).
 */
async function rest(button: Locator, where: Rest) {
  await button.evaluate((el, where) => {
    if (where === 'brought into view') {
      el.scrollIntoView({ block: 'nearest' });
      return;
    }
    for (let n = el.parentElement; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (!/(auto|scroll)/.test(s.overflowY) || n.scrollHeight <= n.clientHeight) continue;
      const max = n.scrollHeight - n.clientHeight;
      if (where === 'bottom edge') {
        // Scroll to the end, then back until the button's bottom meets the screen's.
        n.scrollTop = max;
        const gap = window.innerHeight - el.getBoundingClientRect().bottom;
        n.scrollTop = Math.max(0, max - Math.max(0, Math.floor(gap)));
      } else n.scrollTop = where === 'top' ? 0 : where === 'middle' ? Math.round(max / 2) : max;
    }
  }, where);
}

/**
 * A grid of points over the button: 9 across × 3 down inside its pill shape
 * (the round ends start half its height in), plus both ends of its middle
 * row. Each must hit the button or a child of it. Returns the misses.
 */
async function misses(button: Locator): Promise<string[]> {
  return button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const out: string[] = [];
    if (r.top < 0 || r.left < 0 || r.bottom > window.innerHeight + 0.5 || r.right > window.innerWidth + 0.5) {
      out.push(`off screen: ${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)}`);
    }
    const inset = Math.min(r.height / 2, r.width / 2);
    const xs = Array.from({ length: 9 }, (_, i) => r.left + inset + ((r.width - 2 * inset) * i) / 8);
    const pts: Array<[number, number]> = [];
    for (const y of [r.top + 4, (r.top + r.bottom) / 2, r.bottom - 4]) for (const x of xs) pts.push([x, y]);
    pts.push([r.left + 4, (r.top + r.bottom) / 2], [r.right - 4, (r.top + r.bottom) / 2]);
    for (const [x, y] of pts) {
      const hit = document.elementFromPoint(x, y);
      if (hit && (hit === el || el.contains(hit))) continue;
      const name = hit ? hit.closest('button')?.getAttribute('aria-label') || `${hit.tagName}.${String(hit.className).slice(0, 60)}` : 'nothing';
      out.push(`(${Math.round(x)},${Math.round(y)}) → ${name}`);
    }
    return out;
  });
}

async function expectFooterTappable(app: App, where: string) {
  for (const name of ['Save', 'Save & share']) {
    const button = editor(app).getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).last();
    await expect(button).toBeAttached();
    for (const at of ['bottom edge', 'brought into view', 'top', 'middle', 'end'] as Rest[]) {
      await rest(button, at);
      await app.settle();
      expect.soft(await misses(button), `${name} (${where}, form scrolled to ${at}): points a tap would not reach`).toEqual([]);
    }
  }
}

test('@smoke the quote editor opened from a gig: every point of its footer actions takes the tap', async ({ app }) => {
  await app.editDb((db) => {
    db.events.find((e) => e.id === EVENT_IDS.wedding)!.status = 'tentative';
  });
  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Edit quote');
  await expect(editor(app)).toBeVisible();
  await app.settle();
  await expectFooterTappable(app, 'from a gig');
});

test('@smoke the quote editor opened from Quotes: every point of its footer actions takes the tap', async ({ app }) => {
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), GALA);
  await expect(quotePage(app)).toBeVisible();
  await app.settle();
  await quoteMore(app, 'Edit quote');
  await expect(editor(app)).toBeVisible();
  await app.settle();
  await expectFooterTappable(app, 'from Quotes');
});

/**
 * Review of the fix: with the keyboard up (an Android foldable in tabletop
 * keeps a strip of the Deck above the keys) the pinned bar would cover the
 * field being typed in, as the keyboard code lifts the field to the strip's
 * bottom. While typing, the actions go back to the end of the form; with the
 * keyboard down, focus scrolling keeps a field clear of the pinned bar.
 */
test('@smoke the quote editor on the Deck: the actions follow the form while typing, and focus keeps fields clear of them', async ({ app }) => {
  await app.editDb((db) => {
    db.events.find((e) => e.id === EVENT_IDS.wedding)!.status = 'tentative';
  });
  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Edit quote');
  await expect(editor(app)).toBeVisible();
  await app.settle();
  const bar = app.page.locator('.bw-fold-deck .bw-deck-actions').filter({ visible: true });
  test.skip((await bar.count()) === 0, 'No Deck on this profile (only Laptop pose and tent split the screen).');
  const deckRoom = await bar.first().evaluate((el) => getComputedStyle(el.closest('.bw-fold-deck')!).paddingBottom);
  expect(parseFloat(deckRoom), 'the Deck ends at its bottom edge: the pinned bar paints the strip under the pill').toBe(0);
  const deckPadding = await bar.first().evaluate((el) => getComputedStyle(el.closest('.bw-fold-deck')!).scrollPaddingBottom);
  expect(parseFloat(deckPadding), 'the Deck keeps a focused field above its pinned actions').toBeGreaterThan(40);
  await app.page.evaluate(() => {
    document.documentElement.setAttribute('data-keyboard', 'open');
    document.documentElement.setAttribute('data-keyboard-covers', '');
  });
  try {
    expect(await bar.first().evaluate((el) => getComputedStyle(el).position), 'with the keyboard up the actions are not pinned over the field').toBe('static');
    const typing = await bar.first().evaluate((el) => getComputedStyle(el.closest('.bw-fold-deck')!).scrollPaddingBottom);
    expect(parseFloat(typing) || 0, 'with the keyboard up no room is kept for a bar that is no longer pinned').toBe(0);
  } finally {
    await app.page.evaluate(() => {
      document.documentElement.removeAttribute('data-keyboard');
      document.documentElement.removeAttribute('data-keyboard-covers');
    });
  }
});
