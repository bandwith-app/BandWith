import { test, expect } from '../fixtures';
import { openSetlistView } from '../support/live';
import { openEvent, SEED } from '../support/flows';
import { openHubPage } from '../support/hub';

/**
 * Release check 12-02: two things that drew outside their box.
 *
 * - Contracts & docs: a card's raised parts (the rider's "Linked to …" chip,
 *   the "…" button) painted over the pinned "New contract".
 * - Live: "11:30 PM" was wider than its run-of-show tile on the Duo closed on
 *   its side (678×466) and spilled past the tile's border.
 */

test('@smoke Contracts: the list scrolls under the pinned New contract', async ({ app }) => {
  // More documents than fit, all still waiting for the client: the signed ones stay folded under "Done".
  await app.editDb((db) => {
    const like = db.contracts.find((c) => c.status === 'sent')!;
    for (let i = 1; i <= 6; i += 1) db.contracts.push({ ...like, id: `10001799-0000-4000-8000-00000000090${i}`, title: `Fall gala ${i} agreement`, event_id: null, view_token: null });
  });
  await openHubPage(app, 'Contracts & docs');
  const cta = app.page.locator('.bw-sticky-cta').filter({ visible: true }).getByRole('button', { name: app.t('New contract'), exact: true });
  // Tablets keep the primary in the rail: nothing pinned over the list there.
  test.skip((await cta.count()) === 0, 'no pinned primary in this layout');
  await expect(cta).toBeVisible();
  await app.settle();

  const result = await cta.evaluate((button) => {
    const pinned = button.closest('.bw-sticky-cta') as HTMLElement;
    let scroller: HTMLElement | null = pinned.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (!scroller) return { tried: 0, over: [] as string[] };
    const raised = Array.from(scroller.querySelectorAll<HTMLElement>('ul li *')).filter((el) => {
      const z = getComputedStyle(el).zIndex;
      return z !== 'auto' && Number(z) > 0 && el.getBoundingClientRect().width > 0;
    });
    const over: string[] = [];
    let tried = 0;
    for (const el of raised) {
      const b = button.getBoundingClientRect();
      const y = b.top + b.height / 2;
      const r = el.getBoundingClientRect();
      // Bring this part of the card behind the middle of the pinned button.
      scroller.scrollTop += r.top + r.height / 2 - y;
      const now = el.getBoundingClientRect();
      const x = Math.min(Math.max(now.left + now.width / 2, b.left + 4), b.right - 4);
      if (now.top > y || now.bottom < y || now.left > x || now.right < x) continue; // the list doesn't scroll that far
      tried += 1;
      const top = document.elementFromPoint(x, y);
      if (!top || !pinned.contains(top)) over.push((el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 60));
    }
    return { tried, over };
  });
  expect(result.over, 'parts of a card drawn over the pinned "New contract"').toEqual([]);
  // The Duo in Laptop pose (where it showed) has more documents than fit: the check did run.
  if (test.info().project.name === 'duo-laptop') expect(result.tried).toBeGreaterThan(0);
});

test('@smoke Live: every run-of-show time fits its tile', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
  await openSetlistView(app);
  const run = app.page.getByRole('list', { name: app.t('Run of show') }).filter({ visible: true });
  // Layouts where the song takes the room keep the run of show off screen.
  test.skip((await run.count()) === 0, 'no run of show in this layout');
  const spills = await run.first().evaluate((list) => {
    const bounds = list.getBoundingClientRect();
    return Array.from(list.querySelectorAll('li')).flatMap((tile) => {
      const t = tile.getBoundingClientRect();
      // 2.0: a step is a column under a line; the edge to keep away from is only there on a tile with a border.
      const edge = parseFloat(getComputedStyle(tile).borderLeftWidth) > 0 ? 1 : -0.5;
      const out: string[] = [];
      if (t.right > bounds.right + 0.5) out.push(`tile "${tile.textContent}" past the row`);
      // What is seen: "Next step" is only for screen readers.
      const words = document.createTreeWalker(tile, NodeFilter.SHOW_TEXT);
      for (let line = words.nextNode(); line; line = words.nextNode()) {
        if (!line.textContent?.trim() || line.parentElement?.closest('.sr-only')) continue;
        const range = document.createRange();
        range.selectNodeContents(line);
        const r = range.getBoundingClientRect();
        if (r.right > t.right - edge || r.left < t.left + edge) out.push(`"${line.textContent}" past its tile`);
      }
      return out;
    });
  });
  expect(spills).toEqual([]);
});
